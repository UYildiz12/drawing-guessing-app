import { GoogleGenAI, type LiveServerMessage, Modality, type Session } from "@google/genai"

export class GeminiLiveClient {
  private session: Session | null = null
  private listeners: { [key: string]: Function[] } = {}
  private isConnected = false
  private ai: GoogleGenAI

  constructor(private apiKey: string) {
    this.ai = new GoogleGenAI({
      apiKey: this.apiKey,
    })
  }

  private extractGuessFromText(fullText: string): string | null {
    if (!fullText) return null
    const text = String(fullText)

    // Strict match: <guess> ... </guess> (case-insensitive, allows attributes/whitespace)
    const strictMatch = text.match(/<\s*guess\b[^>]*>([\s\S]*?)<\/\s*guess\s*>/i)
    if (strictMatch && strictMatch[1]) {
      const onlyLetters = String(strictMatch[1]).toLowerCase().match(/[a-z]+/)
      return onlyLetters ? onlyLetters[0] : null
    }

    // Fuzzy match for malformed tags: capture between any `<g...s>` and `</g`
    const fuzzyMatch = text.match(/<\s*g[^>]*?s>([\s\S]*?)<\s*\/\s*g/i)
    if (fuzzyMatch && fuzzyMatch[1]) {
      const onlyLetters = String(fuzzyMatch[1]).toLowerCase().match(/[a-z]+/)
      return onlyLetters ? onlyLetters[0] : null
    }

    return null
  }

  async connect(): Promise<void> {
    try {
      console.log("Connecting to Gemini Live API using official SDK...")

      const model = "models/gemini-2.0-flash-live-001" //NEVER CHANGE THIS MODEL

      const config = {
        responseModalities: [Modality.TEXT],
        systemInstruction: {
          parts: [
            {
              text:
                "You are analyzing a user drawing of an animal. First, think about what you see, what features does the drawing have and what has the user tryed to add to the draing. Then output ONLY the final single lowercase animal name inside <guess>...</guess>. Example: 'It has stripes and whiskers. Looks feline. <guess>tiger</guess>'. If unsure, use <guess>unknown</guess>. Do not include anything after </guess>."+
                "Example: 'It has stripes and whiskers. Looks feline. <guess>tiger</guess>'"+
                "Example: 'It has scales and fins. Looks like fish. <guess>fish</guess>'"+

                "Also if you guessed the animal before think about other animals that could fit the drawing it's not usefull to guess the same animal again"
            },
          ],
        },
        generationConfig: {
          temperature: 0.9,
          maxOutputTokens: 500,
        },
      }

      this.session = await this.ai.live.connect({
        model,
        config,
        callbacks: {
          onopen: () => {
            console.log("Gemini Live API connected successfully")
            this.isConnected = true
            this.emit("connected", true)
          },
          onmessage: (message: LiveServerMessage) => {
            this.handleMessage(message)
          },
          onerror: (error: ErrorEvent) => {
            console.error("Live API error:", error.message)
            this.emit("error", error.message)
          },
          onclose: (event: CloseEvent) => {
            console.log("Live API connection closed:", event.reason)
            this.isConnected = false
            this.emit("connected", false)
          },
        },
      })

      console.log("Live API session established")

      // Kick the model to confirm it can respond
      try {
        await this.session.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [{ text: "Reply with the single word: ready" }],
            },
          ],
        })
      } catch (kickErr) {
        console.warn("Failed to request readiness response:", kickErr)
      }
    } catch (error) {
      console.error("Failed to connect to Live API:", error)
      throw new Error(`Failed to connect to Live API: ${error}`)
    }
  }

  private handleMessage(message: LiveServerMessage) {
    console.log("Received message from Live API:", JSON.stringify(message, null, 2))

    let guess: string | null = null

    // Try different possible message structures
    if (message.serverContent?.modelTurn?.parts) {
      const parts: any[] = (message.serverContent.modelTurn as any).parts || []
      const combinedText = parts.map((p: any) => p?.text || "").join(" ").trim()
      const extracted = this.extractGuessFromText(combinedText)
      if (extracted) {
        guess = extracted
      } else if (combinedText) {
        const firstWord = combinedText.match(/[a-z]+/i)
        guess = firstWord ? firstWord[0].toLowerCase() : "unknown"
      }
    } else if (message.serverContent?.turnComplete) {
      // Handle turn complete messages
      console.log("Turn complete received")
    } else if (message.toolCall) {
      // Handle tool calls if any
      console.log("Tool call received:", message.toolCall)
    } else if (message.serverContent) {
      // Try to extract text from any serverContent structure
      console.log("Other serverContent:", message.serverContent)

      // Check for different possible text locations
      const sc: any = message.serverContent as any
      if (sc?.parts && Array.isArray(sc.parts)) {
        const combinedText = sc.parts.map((p: any) => p?.text || "").join(" ").trim()
        const extracted = this.extractGuessFromText(combinedText)
        if (extracted) {
          guess = extracted
        } else if (combinedText) {
          const firstWord = combinedText.match(/[a-z]+/i)
          guess = firstWord ? firstWord[0].toLowerCase() : "unknown"
        }
      }
    }

    if (guess) {
      console.log("AI guess extracted:", guess)
      this.emit("guess", guess)
    } else {
      console.log("No guess found in message structure")
    }
  }

  async sendImage(imageData: string) {
    if (!this.session || !this.isConnected) {
      console.warn("Session not ready")
      return
    }

    try {
      // Detect mime type and remove data URL prefix if present
      let base64Data = imageData
      let mimeType = "image/png"
      if (imageData.startsWith("data:image/")) {
        const match = imageData.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)
        if (match && match[1]) {
          mimeType = match[1]
        }
        base64Data = imageData.split(",")[1]
      }

      console.log("Sending image to Live API...")

      // Send the image with a prompt
      await this.session.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [
              {
                text:
                  "Please think about the features of the drawing, what the user is trying to add to the drawing and what the final animal can be and then output the final lowercase animal name wrapped in <guess>...</guess>.",
              },
              {
                inlineData: {
                  data: base64Data,
                  mimeType,
                },
              },
            ],
          },
        ],
      })

      // Rely on server to deliver modelTurn messages automatically
    } catch (error) {
      console.error("Error sending image:", error)
      this.emit("error", error)
    }
  }

  on(event: string, callback: Function) {
    if (!this.listeners[event]) {
      this.listeners[event] = []
    }
    this.listeners[event].push(callback)
  }

  off(event: string, callback: Function) {
    if (this.listeners[event]) {
      this.listeners[event] = this.listeners[event].filter((cb) => cb !== callback)
    }
  }

  private emit(event: string, data: any) {
    if (this.listeners[event]) {
      this.listeners[event].forEach((callback) => callback(data))
    }
  }

  disconnect() {
    if (this.session) {
      this.session.close()
      this.session = null
    }
    this.isConnected = false
    console.log("Gemini Live API client disconnected")
  }

  get connected(): boolean {
    return this.isConnected
  }
}
