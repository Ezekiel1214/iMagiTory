import { GoogleGenAI, Modality, Type } from "@google/genai";
import { ConversationTurn } from '../types';

if (!process.env.API_KEY) {
  throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const visionModel = 'gemini-2.5-flash';
const textModel = 'gemini-2.5-flash';
const imageModel = 'gemini-2.5-flash-image';
const ttsModel = 'gemini-2.5-flash-preview-tts';


// Function to convert base64 to a GenerativePart object
function fileToGenerativePart(base64: string, mimeType: string) {
  return {
    inlineData: {
      data: base64,
      mimeType
    },
  };
}

export async function analyzeImage(base64Data: string, mimeType: string): Promise<string> {
  try {
    const imagePart = fileToGenerativePart(base64Data, mimeType);
    const prompt = "Describe this image in detail, focusing on any iMagiTory characters or objects. Include colors, expressions, poses, and the overall scene. Be creative and vivid in your description.";

    const response = await ai.models.generateContent({
      model: visionModel,
      contents: { parts: [{ text: prompt }, imagePart] },
    });
    
    return response.text;
  } catch (error) {
    console.error("Gemini API error (analyzeImage):", error);
    throw new Error("Failed to analyze image with Gemini API.");
  }
}

export async function generateScript(conversationHistory: ConversationTurn[]): Promise<string> {
  try {
    const response = await ai.models.generateContent({
      model: textModel,
      contents: conversationHistory,
    });
    
    return response.text;
  } catch (error) {
    console.error("Gemini API error (generateScript):", error);
    throw new Error("Failed to generate script with Gemini API.");
  }
}

export async function generateFullStory(imageDescription: string, userContext: string): Promise<string> {
    try {
        const prompt = `Based on this scene: ${imageDescription}\n${userContext ? `And this context: ${userContext}` : ''}\n\nWrite a complete, short story for children about the characters. The story should have a clear beginning, middle, and end. Keep it under 400 words.`;
        const response = await ai.models.generateContent({
            model: textModel,
            contents: prompt,
        });
        return response.text;
    } catch (error) {
        console.error("Gemini API error (generateFullStory):", error);
        throw new Error("Failed to generate full story with Gemini API.");
    }
}

export async function splitStoryIntoScripts(fullStory: string, duration: number): Promise<string[]> {
    try {
        const prompt = `Take the following story and split it into a series of engaging ${duration}-second video scripts. Each script should be a separate chapter of the story, have 3-4 scenes with timestamps (e.g., [0s], [${Math.round(duration/2)}s], [${duration-2}s]). Output ONLY a JSON array of strings, where each string is a complete script.\n\nStory:\n${fullStory}`;
        const response = await ai.models.generateContent({
            model: textModel,
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.STRING,
                    },
                },
            },
        });
        
        const jsonStr = response.text.trim();
        return JSON.parse(jsonStr);

    } catch (error) {
        console.error("Gemini API error (splitStoryIntoScripts):", error);
        throw new Error("Failed to split story with Gemini API.");
    }
}

export async function generateStoryboardImage(prompt: string): Promise<string> {
    try {
        const response = await ai.models.generateContent({
            model: imageModel,
            contents: {
                parts: [{ text: prompt }],
            },
            config: {
                responseModalities: [Modality.IMAGE],
            },
        });

        const firstPart = response.candidates?.[0]?.content?.parts?.[0];
        if (firstPart?.inlineData) {
            return firstPart.inlineData.data;
        }
        
        throw new Error("No image data found in the response.");
    } catch (error) {
        console.error("Gemini API error (generateStoryboardImage):", error);
        throw new Error("Failed to generate storyboard image with Gemini API.");
    }
}

export async function generateSpeech(text: string, voiceName: string): Promise<string> {
    try {
        const response = await ai.models.generateContent({
            model: ttsModel,
            contents: [{ parts: [{ text }] }],
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: { voiceName },
                    },
                },
            },
        });

        const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (audioData) {
            return audioData;
        }
        throw new Error("No audio data found in the response.");
    } catch (error) {
        console.error("Gemini API error (generateSpeech):", error);
        throw new Error("Failed to generate speech with Gemini API.");
    }
}