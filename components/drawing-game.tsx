"use client"

import type React from "react"
import { useRef, useEffect, useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Eraser, RotateCcw, Palette, AlertCircle } from "lucide-react"
import { GeminiLiveClient } from "@/lib/gemini-live-client"

interface DrawingGameProps {
  apiKey: string
}

export function DrawingGame({ apiKey }: DrawingGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [currentGuess, setCurrentGuess] = useState("...")
  const [timeLeft, setTimeLeft] = useState(60)
  const [gameStarted, setGameStarted] = useState(false)
  const [targetAnimal, setTargetAnimal] = useState("")
  const [gameWon, setGameWon] = useState(false)
  const [showStartScreen, setShowStartScreen] = useState(true)
  const [brushSize, setBrushSize] = useState(3)
  const [brushColor, setBrushColor] = useState("#2563eb")
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [hasDrawing, setHasDrawing] = useState(false)
  const [geminiClient, setGeminiClient] = useState<GeminiLiveClient | null>(null)
  const [isConnected, setIsConnected] = useState(false)

  useEffect(() => {
    if (!apiKey) {
      setApiError("API key not provided")
      console.warn("[Gemini] No API key provided. Enter it on the landing page or set NEXT_PUBLIC_GEMINI_API_KEY.")
      return
    }

    console.log("[Gemini] API key detected:", `${apiKey.slice(0, 5)}…`)

    const client = new GeminiLiveClient(apiKey)

    client.on("guess", (guess: string) => {
      console.log("[Gemini] guess event:", guess)
      setCurrentGuess(guess)
      setIsAnalyzing(false)

      if (targetAnimal && guess.toLowerCase().trim() === targetAnimal.toLowerCase().trim()) {
        console.log("[Gemini] matched target animal:", targetAnimal)
        setGameWon(true)
        setGameStarted(false)
      }
    })

    client.on("connected", (connected: boolean) => {
      console.log("[Gemini] connected state:", connected)
      setIsConnected(connected)
      if (connected) {
        setApiError(null)
        console.log("Gemini Live API connected successfully")
      }
    })

    client.on("error", (error: any) => {
      console.error("[Gemini] error event:", error)
      setApiError(typeof error === "string" ? error : "Error with Live API connection")
      setIsAnalyzing(false)
    })

    client.connect().catch((error) => {
      console.error("Failed to connect to Live API:", error)
      setApiError("Failed to connect to Gemini Live API. Please check your API key.")
    })

    setGeminiClient(client)

    return () => {
      client.disconnect()
    }
  }, [targetAnimal, apiKey])

  useEffect(() => {
    let interval: NodeJS.Timeout
    if (gameStarted && timeLeft > 0 && !gameWon) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1)
      }, 1000)
    }
    return () => clearInterval(interval)
  }, [gameStarted, timeLeft, gameWon])

  useEffect(() => {
    let aiInterval: NodeJS.Timeout

    if (gameStarted && timeLeft > 0 && hasDrawing && !gameWon) {
      const useLive = Boolean(geminiClient && isConnected)
      const intervalMs = useLive ? 500 : 2000 // 2 fps for Live, slower for REST to avoid 429

      aiInterval = setInterval(async () => {
        const canvas = canvasRef.current
        if (!canvas) return

        setIsAnalyzing(true)

        try {
          if (useLive) {
            // Composite frame to white background and send
            const imageData = getCanvasFrameDataUrl("image/png")
            console.log("[Gemini] sending image (live) length:", imageData.length)
            await geminiClient!.sendImage(imageData)
          } else {
            const imageDataPng = getCanvasFrameDataUrl("image/png")
            console.log("[API] sending image to /api/analyze-drawing. length:", imageDataPng.length)
            const res = await fetch("/api/analyze-drawing", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ imageData: imageDataPng, apiKey }),
            })
            const data = await res.json()
            if (!res.ok || !data?.success) {
              console.warn("[API] analysis error:", data)
              setApiError(data?.error || "Analysis error")
            } else if (data.guess) {
              const cleaned = String(data.guess).toLowerCase().match(/[a-z]+/)
              const single = cleaned ? cleaned[0] : "unknown"
              console.log("[API] guess:", single)
              setCurrentGuess(single)
              setApiError(null)
              if (targetAnimal && single.toLowerCase().trim() === targetAnimal.toLowerCase().trim()) {
                setGameWon(true)
                setGameStarted(false)
              }
            }
          }
        } catch (error) {
          console.error("[Analyze] Error:", error)
          setApiError("Analysis error")
        } finally {
          setIsAnalyzing(false)
        }
      }, intervalMs)
    }

    return () => clearInterval(aiInterval)
  }, [gameStarted, timeLeft, hasDrawing, gameWon, apiKey, targetAnimal, geminiClient, isConnected])

  // Initialize canvas dimensions on mount
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    canvas.width = 600
    canvas.height = 400

    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return

    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }, [])

  // Update canvas drawing properties when brush settings change
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return

    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.strokeStyle = brushColor
    ctx.lineWidth = brushSize
  }, [brushColor, brushSize])

  const checkForDrawing = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return false

    const ctx = canvas.getContext("2d")
    if (!ctx) return false

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const data = imageData.data

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]

      if (r < 250 || g < 250 || b < 250) {
        return true
      }
    }
    return false
  }, [])

  const startDrawing = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current
      if (!canvas) return

      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top

      const ctx = canvas.getContext("2d")
      if (!ctx) return

      setIsDrawing(true)
      ctx.beginPath()
      ctx.moveTo(x, y)

      if (!gameStarted) {
        setGameStarted(true)
      }
    },
    [gameStarted],
  )

  const draw = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!isDrawing) return

      const canvas = canvasRef.current
      if (!canvas) return

      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top

      const ctx = canvas.getContext("2d")
      if (!ctx) return

      ctx.lineTo(x, y)
      ctx.stroke()

      setHasDrawing(checkForDrawing())
    },
    [isDrawing, checkForDrawing],
  )

  const stopDrawing = useCallback(() => {
    setIsDrawing(false)
  }, [])

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    setCurrentGuess("...")
    setHasDrawing(false)
    setApiError(null)
  }, [])

  const saveSnapshot = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      // Composite onto a white background to ensure non-transparent frames
      const off = document.createElement("canvas")
      off.width = canvas.width
      off.height = canvas.height
      const octx = off.getContext("2d")
      if (!octx) return
      octx.fillStyle = "#ffffff"
      octx.fillRect(0, 0, off.width, off.height)
      octx.drawImage(canvas, 0, 0)
      const dataUrl = off.toDataURL("image/png")
      const a = document.createElement("a")
      a.href = dataUrl
      const ts = new Date().toISOString().replace(/[:.]/g, "-")
      a.download = `snapshot-${ts}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      console.log("[Snapshot] saved", a.download)
    } catch (e) {
      console.error("[Snapshot] failed", e)
    }
  }, [])

  const getCanvasFrameDataUrl = useCallback(
    (mime: "image/png" | "image/jpeg" = "image/png", quality?: number, scale: number = 0.5) => {
      const canvas = canvasRef.current
      if (!canvas) return ""
      const off = document.createElement("canvas")
      
      // Downscale the canvas dimensions
      off.width = Math.floor(canvas.width * scale)
      off.height = Math.floor(canvas.height * scale)
      
      const octx = off.getContext("2d")
      if (!octx) return ""
      
      // Always white background for the frame
      octx.fillStyle = "#ffffff"
      octx.fillRect(0, 0, off.width, off.height)
      
      // Draw the original canvas scaled down
      octx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, off.width, off.height)
      
      try {
        return off.toDataURL(mime, quality)
      } catch {
        return off.toDataURL("image/png")
      }
    },
    [],
  )

  const startGame = useCallback(
    (animal: string) => {
      setTargetAnimal(animal)
      setShowStartScreen(false)
      setGameStarted(false)
      setGameWon(false)
      setTimeLeft(60)
      setCurrentGuess("...")
      clearCanvas()
    },
    [clearCanvas],
  )

  const resetGame = useCallback(() => {
    if (geminiClient) {
      try {
        geminiClient.disconnect()
      } catch {}
    }
    setGameStarted(false)
    setTimeLeft(60)
    setCurrentGuess("...")
    setIsAnalyzing(false)
    setHasDrawing(false)
    setGameWon(false)
    setTargetAnimal("")
    setShowStartScreen(true)
    clearCanvas()
  }, [clearCanvas])

  if (showStartScreen) {
    return (
      <div className="flex items-center justify-center min-h-[600px]">
        <Card className="p-8 bg-white/90 backdrop-blur-sm max-w-md text-center">
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Drawing Guessing Game</h2>
          <p className="text-gray-600 mb-6">Choose an animal to draw and see if Gemini AI can guess it!</p>

          <div className="space-y-4">
            <input
              type="text"
              placeholder="Enter an animal (e.g., cat, elephant, bird)"
              className="w-full p-3 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:outline-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.currentTarget.value.trim()) {
                  startGame(e.currentTarget.value.trim())
                }
              }}
            />

            <div className="grid grid-cols-2 gap-2">
              {["Cat", "Dog", "Elephant", "Bird", "Fish", "Lion"].map((animal) => (
                <Button key={animal} variant="outline" onClick={() => startGame(animal)} className="p-2 text-sm">
                  {animal}
                </Button>
              ))}
            </div>
          </div>

          {apiError && (
            <div className="flex items-center justify-center gap-2 mt-4 text-amber-600">
              <AlertCircle className="w-4 h-4" />
              <p className="text-sm">API connection error</p>
            </div>
          )}
            {geminiClient && (
              <div className="mt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    try {
                      geminiClient.disconnect()
                    } catch {}
                  }}
                >
                  Close Live Session
                </Button>
              </div>
            )}
        </Card>
      </div>
    )
  }

  if (gameWon) {
    return (
      <div className="flex items-center justify-center min-h-[600px]">
        <Card className="p-8 bg-gradient-to-br from-green-100 to-blue-100 max-w-md text-center">
          <div className="text-6xl mb-4">🎉</div>
          <h2 className="text-3xl font-bold text-green-700 mb-2">You Won!</h2>
          <p className="text-lg text-gray-700 mb-4">
            Gemini AI correctly guessed: <span className="font-bold text-blue-600 capitalize">{targetAnimal}</span>
          </p>
          <p className="text-gray-600 mb-6">
            You were drawing: <span className="font-semibold capitalize">{targetAnimal}</span>
          </p>

          <Button onClick={resetGame} className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2">
            Play Again
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex gap-6 items-start justify-center min-h-screen">
      <div className="flex flex-col items-center w-[650px]">
        <Card className="p-4 mb-4 bg-blue-50 border-blue-200 h-16 flex items-center justify-center">
          <p className="text-center text-blue-800 font-medium">
            Draw a <span className="font-bold capitalize">{targetAnimal}</span> and see if Gemini AI can guess it!
          </p>
        </Card>

        <Card className="p-4 mb-4 bg-white/80 backdrop-blur-sm h-20 flex items-center justify-center">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-gray-600" />
              <input
                type="color"
                value={brushColor}
                onChange={(e) => setBrushColor(e.target.value)}
                className="w-8 h-8 rounded border-2 border-gray-300 cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">Size:</span>
              <input
                type="range"
                min="1"
                max="10"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-20"
              />
              <span className="text-sm text-gray-600 w-6">{brushSize}</span>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={clearCanvas}
              className="flex items-center gap-2 bg-transparent"
            >
              <Eraser className="w-4 h-4" />
              Clear
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={saveSnapshot}
              className="flex items-center gap-2 bg-transparent"
            >
              Save Frame
            </Button>

            <Button variant="outline" size="sm" onClick={resetGame} className="flex items-center gap-2 bg-transparent">
              <RotateCcw className="w-4 h-4" />
              New Game
            </Button>
          </div>
        </Card>

        <Card className="p-6 bg-gradient-to-br from-white to-gray-50 shadow-xl border-4 border-amber-200 w-[624px] h-[436px] flex items-center justify-center">
          <div className="relative">
            <div className="absolute -top-2 -left-2 w-4 h-4 bg-amber-300 rounded-full shadow-md"></div>
            <div className="absolute -top-2 -right-2 w-4 h-4 bg-amber-300 rounded-full shadow-md"></div>
            <div className="absolute -bottom-2 -left-2 w-4 h-4 bg-amber-300 rounded-full shadow-md"></div>
            <div className="absolute -bottom-2 -right-2 w-4 h-4 bg-amber-300 rounded-full shadow-md"></div>

            <canvas
              ref={canvasRef}
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              className="border-2 border-gray-200 rounded-lg cursor-crosshair shadow-inner bg-white"
              style={{ touchAction: "none", width: "600px", height: "400px" }}
              width={600}
              height={400}
            />
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-4 w-[250px] mt-[11rem]">
        <Card className="p-6 bg-white/80 backdrop-blur-sm text-center h-32 flex flex-col justify-center">
          <h3 className="text-lg font-semibold text-gray-700 mb-2">Time Left</h3>
          <div className={`text-4xl font-bold ${timeLeft <= 10 ? "text-red-500" : "text-blue-600"}`}>{timeLeft}s</div>
          <div className="h-6 flex items-center justify-center mt-2">
            {timeLeft === 0 && <p className="text-red-500 font-medium">Time's up!</p>}
          </div>
        </Card>

        <Card className="p-6 bg-white/80 backdrop-blur-sm text-center h-48 flex flex-col">
          <h3 className="text-lg font-semibold text-gray-700 mb-4">Gemini AI Guess</h3>
          <div className="bg-gradient-to-r from-purple-100 to-blue-100 rounded-lg p-4 flex-1 flex items-center justify-center relative">
            {isAnalyzing && (
              <div className="absolute top-2 right-2">
                <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
              </div>
            )}
              <span className="text-2xl font-bold text-gray-800 capitalize min-w-[8ch] inline-block text-center">
                {currentGuess}
              </span>
          </div>

          <div className="mt-2 min-h-[2rem] px-2 flex items-center justify-center">
            {apiError ? (
              <div className="flex items-center justify-center gap-2 text-amber-600">
                <AlertCircle className="w-4 h-4" />
                <p className="text-sm">API connection error</p>
              </div>
            ) : (
              <p className="text-sm text-gray-500 text-center break-words">
                {gameStarted
                  ? hasDrawing
                      ? isAnalyzing
                      ? "Analyzing..."
                      : isConnected
                      ? "Live: 2 fps"
                      : "Every 2s"
                    : "Start drawing to get AI guesses!"
                  : "Start drawing to begin!"}
              </p>
            )}
          </div>
        </Card>

        <Card className="p-4 bg-white/80 backdrop-blur-sm min-h-[6rem]">
          <div className="text-center h-full flex flex-col justify-center">
            <div className={`w-3 h-3 rounded-full mx-auto mb-2 ${isConnected ? "bg-green-500" : "bg-gray-400"}`}></div>
            <p className="text-sm text-gray-600">{isConnected ? "API Ready" : "Initializing..."}</p>
            <p className="text-xs text-blue-600 mt-1 break-words text-center px-2">Target: {targetAnimal}</p>
            <div className="h-3 flex items-center justify-center">
              {isConnected && !apiError && <p className="text-xs text-blue-600">Live API active</p>}
              {apiError && <p className="text-xs text-amber-600">Live API error</p>}
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
