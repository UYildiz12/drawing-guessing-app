"use client"

import { useState, useEffect } from "react"
import { DrawingGame } from "@/components/drawing-game"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AlertCircle, Eye, EyeOff } from "lucide-react"

export default function Home() {
  const [apiKey, setApiKey] = useState<string | null>(null)
  const [inputKey, setInputKey] = useState("")
  const [showKey, setShowKey] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    // Check for API key in environment variables first
    const envKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY
    if (envKey) {
      setApiKey(envKey)
      return
    }

    // Check localStorage for previously saved API key
    const savedKey = localStorage.getItem("gemini_api_key")
    if (savedKey) {
      setApiKey(savedKey)
    }
  }, [])

  const handleSubmitKey = () => {
    if (!inputKey.trim()) {
      setError("Please enter an API key")
      return
    }

    if (!inputKey.startsWith("AIza")) {
      setError("Invalid API key format. Gemini API keys start with 'AIza'")
      return
    }

    // Store securely in localStorage
    localStorage.setItem("gemini_api_key", inputKey.trim())
    setApiKey(inputKey.trim())
    setError("")
  }

  const handleClearKey = () => {
    localStorage.removeItem("gemini_api_key")
    setApiKey(null)
    setInputKey("")
    setError("")
  }

  if (!apiKey) {
    return (
      <main className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 p-4 flex items-center justify-center">
        <Card className="p-8 bg-white/90 backdrop-blur-sm max-w-md w-full">
          <div className="text-center mb-6">
            <h1 className="text-3xl font-bold text-gray-800 mb-2">🎨 Animal Drawing Guesser</h1>
            <p className="text-gray-600">Enter your Gemini API key to start playing</p>
          </div>

          <div className="space-y-4">
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                placeholder="Enter your Gemini API key (AIza...)"
                value={inputKey}
                onChange={(e) => setInputKey(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSubmitKey()}
                className="w-full p-3 pr-10 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {error && (
              <div className="flex items-center gap-2 text-red-600 text-sm">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
              </div>
            )}

            <Button onClick={handleSubmitKey} className="w-full bg-blue-600 hover:bg-blue-700 text-white">
              Start Game
            </Button>

            <div className="text-xs text-gray-500 space-y-2">
              <p>• Your API key is stored locally in your browser</p>
              <p>
                • Get your free API key at{" "}
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline"
                >
                  Google AI Studio
                </a>
              </p>
              <p>• Your key is never sent to our servers</p>
            </div>
          </div>
        </Card>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 p-4">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-gray-800">🎨 Animal Drawing Guesser</h1>
          <Button
            variant="outline"
            size="sm"
            onClick={handleClearKey}
            className="text-red-600 hover:text-red-700 hover:bg-red-50 bg-transparent"
          >
            Change API Key
          </Button>
        </div>
        <DrawingGame apiKey={apiKey} />
      </div>
    </main>
  )
}
