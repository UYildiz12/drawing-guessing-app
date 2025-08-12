import { type NextRequest, NextResponse } from "next/server"

let lastRequestTime = 0
const MIN_REQUEST_INTERVAL = 1000 // 1 second minimum between requests

export async function POST(request: NextRequest) {
  try {
    const now = Date.now()
    if (now - lastRequestTime < MIN_REQUEST_INTERVAL) {
      return NextResponse.json({
        guess: "waiting",
        success: true,
      })
    }
    lastRequestTime = now

    const { imageData, apiKey: apiKeyFromClient } = await request.json()

    if (!imageData) {
      return NextResponse.json({ error: "No image data provided" }, { status: 400 })
    }

    // Check if API key is available (prefer server env, but allow client-provided for local dev)
    const apiKey = process.env.GEMINI_API_KEY || apiKeyFromClient
    if (!apiKey) {
      return NextResponse.json(
        {
          guess: "API key needed",
          error: "Gemini API key not configured. Please add GEMINI_API_KEY to your environment variables.",
        },
        { status: 200 },
      )
    }

    // Convert base64 to proper format for Gemini
    const base64Data = imageData.replace(/^data:image\/[a-z]+;base64,/, "")

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                  "You are analyzing a user drawing of an animal. First, think about what you see, what features does the drawing have and what has the user tryed to add to the draing. Then output ONLY the final single lowercase animal name inside <guess>...</guess>. Example: 'It has stripes and whiskers. Looks feline. <guess>tiger</guess>'. If unsure, use <guess>unknown</guess>. Do not include anything after </guess>."+
                  "Example: 'It has stripes and whiskers. Looks feline. <guess>tiger</guess>'"+
                  "Example: 'It has scales and fins. Looks like fish. <guess>fish</guess>'"+
  
                  "Also if you guessed the animal before think about other animals that could fit the drawing it's not usefull to guess the same animal again"
                },
                {
                  inline_data: {
                    mime_type: "image/png",
                    data: base64Data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.9,
            maxOutputTokens: 500,
          },
        }),
      },
    )

    if (!response.ok) {
      throw new Error(`Gemini API error: ${response.status}`)
    }

    const data = await response.json()

    // Extract the guess from Gemini's response
    const text = data.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join(" ") || ""
    // Try strict <guess>...</guess>
    let rawGuess = ""
    const strict = text.match(/<\s*guess\b[^>]*>([\s\S]*?)<\/\s*guess\s*>/i)
    if (strict && strict[1]) {
      rawGuess = String(strict[1]).trim().toLowerCase()
    } else {
      // Fuzzy: capture between <g...s> and </g
      const fuzzy = text.match(/<\s*g[^>]*?s>([\s\S]*?)<\s*\/\s*g/i)
      rawGuess = (fuzzy && fuzzy[1] ? String(fuzzy[1]).trim().toLowerCase() : text.trim().toLowerCase())
    }

    // Clean up the response to ensure it's a single word (fallback to first a-z word or 'unknown')
    const firstWordMatch = rawGuess.match(/[a-zA-Z]+/)
    const singleWordGuess = firstWordMatch ? firstWordMatch[0].toLowerCase() : "unknown"

    return NextResponse.json({
      guess: singleWordGuess || "thinking",
      success: true,
    })
  } catch (error) {
    console.error("Error analyzing drawing:", error)
    return NextResponse.json(
      {
        guess: "error",
        error: "Failed to analyze drawing",
      },
      { status: 500 },
    )
  }
}
