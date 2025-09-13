'use client';

import Image from "next/image";
import { useState, useEffect } from "react";
import { useVoiceControls } from '../hooks/useVoiceControls';

interface Step {
  stepNumber: number;
  imageUrl: string;
  description: string;
}

interface Instructions {
  steps: Step[];
}

export default function Home() {
  const [instructions, setInstructions] = useState<Instructions | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [aiResponse, setAiResponse] = useState<string>('');
  const [isLoadingAI, setIsLoadingAI] = useState<boolean>(false);
  
  // Voice controls
  const {
    transcript,
    listening,
    resetTranscript,
    toggleListening,
    browserSupportsSpeechRecognition,
    speak
  } = useVoiceControls();

  useEffect(() => {
    // Load instructions from JSON file
    fetch('/data/instructions.json')
      .then(response => response.json())
      .then((data: Instructions) => setInstructions(data))
      .catch(error => console.error('Error loading instructions:', error));
  }, []);

  // Space bar hotkey for voice toggle
  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.code === 'Space' && event.target === document.body) {
        event.preventDefault();
        toggleListening();
      }
    };

    document.addEventListener('keydown', handleKeyPress);
    return () => document.removeEventListener('keydown', handleKeyPress);
  }, [toggleListening]);

  // Process voice commands when listening stops
  useEffect(() => {
    if (!listening && transcript) {
      const command = transcript.toLowerCase();
      if (command.includes('next')) {
        handleNext();
        speak('Moving to the next step');
      } else if (command.includes('back')) {
        handlePrevious();
        speak('Going back to the previous step');
      } else {
        // This is a clarifying question - send to backend
        handleAskQuestion(transcript);
      }
      resetTranscript();
    }
  }, [listening, transcript, resetTranscript, speak, currentStep]);

  // Function to handle AI questions
  const handleAskQuestion = async (question: string) => {
    setIsLoadingAI(true);
    setAiResponse('');
    
    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ question, currentStep }),
      });

      if (!response.ok) {
        throw new Error('Failed to get AI response');
      }

      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullResponse = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          fullResponse += chunk;
          setAiResponse(fullResponse);
        }

        // Speak the final response
        if (fullResponse) {
          speak(fullResponse);
        }
      }
    } catch (error) {
      console.error('Error asking question:', error);
      const errorMessage = 'Sorry, I encountered an error while processing your question.';
      setAiResponse(errorMessage);
      speak(errorMessage);
    } finally {
      setIsLoadingAI(false);
    }
  };

  if (!instructions) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading instructions...</div>
      </div>
    );
  }

  // Show warning if browser doesn't support speech recognition
  if (!browserSupportsSpeechRecognition) {
    console.warn('Speech recognition not supported in this browser');
  }

  const currentStepData = instructions.steps[currentStep];
  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === instructions.steps.length - 1;

  const handlePrevious = () => {
    if (!isFirstStep) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleNext = () => {
    if (!isLastStep) {
      setCurrentStep(currentStep + 1);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">AI Lego Tutor</h1>
          <p className="text-gray-600">Step-by-step instructions to build your Lego car</p>
          {browserSupportsSpeechRecognition && (
            <div className="mt-4 flex justify-center">
              <button
                onClick={toggleListening}
                className={`flex items-center space-x-2 px-4 py-2 rounded-full font-medium transition-all duration-200 ${
                  listening
                    ? 'bg-red-500 text-white shadow-lg animate-pulse'
                    : 'bg-blue-500 text-white hover:bg-blue-600'
                }`}
              >
                <svg
                  className="w-5 h-5"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    fillRule="evenodd"
                    d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z"
                    clipRule="evenodd"
                  />
                </svg>
                <span>{listening ? 'Listening...' : 'Voice Command'}</span>
              </button>
            </div>
          )}
          {transcript && (
            <div className="mt-2 text-sm text-gray-500">
              <span>You said: "{transcript}"</span>
            </div>
          )}
          {(aiResponse || isLoadingAI) && (
            <div className="mt-4 p-4 bg-green-50 rounded-lg border border-green-200">
              <h3 className="text-sm font-semibold text-green-800 mb-2">AI Tutor Response:</h3>
              <div className="text-sm text-green-700">
                {isLoadingAI && !aiResponse && (
                  <span className="inline-flex items-center">
                    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-green-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Thinking...
                  </span>
                )}
                {aiResponse && (
                  <p className="whitespace-pre-wrap">{aiResponse}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Main Content */}
        <div className="bg-white rounded-lg shadow-lg p-6">
          {/* Step Number */}
          <div className="text-center mb-6">
            <span className="text-2xl font-bold text-blue-600">
              Step {currentStepData.stepNumber} of {instructions.steps.length}
            </span>
          </div>

          {/* Step Image */}
          <div className="flex justify-center mb-6">
            <div className="bg-gray-100 rounded-lg p-4 w-full max-w-md aspect-square flex items-center justify-center">
              <Image
                src={currentStepData.imageUrl}
                alt={`Step ${currentStepData.stepNumber}`}
                width={300}
                height={300}
                className="rounded-lg"
                onError={(e) => {
                  // Handle missing image by showing placeholder
                  const target = e.target as HTMLImageElement;
                  target.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzAwIiBoZWlnaHQ9IjMwMCIgdmlld0JveD0iMCAwIDMwMCAzMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIzMDAiIGhlaWdodD0iMzAwIiBmaWxsPSIjRjNGNEY2Ii8+CjxwYXRoIGQ9Ik0xMjUgMTAwSDE3NVYxNTBIMTI1VjEwMFoiIGZpbGw9IiM5Q0E0QUYiLz4KPHN2ZyBjbGFzcz0idzYgaDYiIGZpbGw9IiM5Q0E0QUYiIHZpZXdCb3g9IjAgMCAyMCAyMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8cGF0aCBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGQ9Ik00IDMgYTIgMiAwIDAgMC0yIDJ2MTBhMiAyIDAgMCAwIDIgMmgxMmEyIDIgMCAwIDAgMi0yVjVhMiAyIDAgMCAwLTItMkg0em0xMiAySDR2MTBoMTJWNXoiIGNsaXAtcnVsZT0iZXZlbm9kZCIgLz4KPC9zdmc+';
                }}
              />
            </div>
          </div>

          {/* Step Description */}
          <div className="text-center mb-8">
            <p className="text-lg text-gray-700 leading-relaxed">
              {currentStepData.description}
            </p>
          </div>

          {/* Voice Instructions */}
          {browserSupportsSpeechRecognition && (
            <div className="mb-6 p-3 bg-blue-50 rounded-lg">
              <p className="text-sm text-blue-700 text-center">
                💡 <strong>Voice Commands:</strong> Say "Next" or "Back" to navigate, or press the <kbd className="px-1 py-0.5 bg-white rounded text-xs">Space</kbd> bar to start listening
              </p>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex justify-between items-center">
            <button
              onClick={handlePrevious}
              disabled={isFirstStep}
              className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                isFirstStep
                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  : 'bg-gray-600 text-white hover:bg-gray-700'
              }`}
            >
              ← Back
            </button>

            <div className="flex space-x-2">
              {instructions.steps.map((_, index) => (
                <div
                  key={index}
                  className={`w-3 h-3 rounded-full ${
                    index === currentStep ? 'bg-blue-600' : 'bg-gray-300'
                  }`}
                />
              ))}
            </div>

            <button
              onClick={handleNext}
              disabled={isLastStep}
              className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                isLastStep
                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
