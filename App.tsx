import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  analyzeImage as analyzeImageWithGemini, 
  generateScript as generateScriptWithGemini,
  generateFullStory,
  splitStoryIntoScripts,
  generateStoryboardImage,
  generateSpeech
} from './services/geminiService';
import { CameraIcon, SparklesIcon, PlusIcon, Trash2Icon, CopyIcon, MoonIcon, SunIcon, CheckIcon, BookOpenIcon, FilmIcon, PencilIcon, HeadphoneIcon, PlayIcon, LoaderIcon } from './components/Icons';
import { Script, ConversationTurn } from './types';

// Audio decoding utilities as per @google/genai guidelines
function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAndBufferAudio(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}


export default function App() {
  const [theme, setTheme] = useState('light');
  const [imageData, setImageData] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatingStory, setGeneratingStory] = useState(false);
  const [generatingAllScripts, setGeneratingAllScripts] = useState(false);
  const [storyboardLoading, setStoryboardLoading] = useState<{ [key: number]: boolean }>({});
  const [imageDescription, setImageDescription] = useState('');
  const [userContext, setUserContext] = useState('');
  const [fullStory, setFullStory] = useState('');
  const [scripts, setScripts] = useState<Script[]>([]);
  const [conversationHistory, setConversationHistory] = useState<ConversationTurn[]>([]);
  const [copiedStates, setCopiedStates] = useState<{[key: string]: boolean}>({});
  const [showStoryOptions, setShowStoryOptions] = useState(false);
  const [isUserWritingStory, setIsUserWritingStory] = useState(false);
  const [scriptDuration, setScriptDuration] = useState<number>(6);
  const [audioState, setAudioState] = useState<{
    scriptId: number | null;
    isGenerating: boolean;
    isPlaying: boolean;
    selectedVoice: 'Zephyr' | 'Kore' | 'Puck';
    error: string | null;
  }>({
    scriptId: null,
    isGenerating: false,
    isPlaying: false,
    selectedVoice: 'Zephyr',
    error: null,
  });


  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);
  
  useEffect(() => {
    // Initialize AudioContext on the client side after the first interaction
    if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
  }, []);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setImagePreview(base64);
      setImageData(base64.split(',')[1]);
      setImageMimeType(file.type);
      analyzeImage(base64.split(',')[1], file.type);
    };
    reader.readAsDataURL(file);
  };

  const analyzeImage = async (base64Data: string, mimeType: string) => {
    setAnalyzing(true);
    clearAll();
    // Re-set the image after clearing
    const reader = new FileReader();
    reader.onload = (event) => setImagePreview(event.target?.result as string);
    const blob = new Blob([Uint8Array.from(atob(base64Data), c => c.charCodeAt(0))], { type: mimeType });
    reader.readAsDataURL(blob);

    try {
      const description = await analyzeImageWithGemini(base64Data, mimeType);
      setImageDescription(description);
    } catch (error) {
      console.error("Error analyzing image:", error);
      setImageDescription("Error analyzing image. Please try again.");
    } finally {
      setAnalyzing(false);
    }
  };

  const generateScript = useCallback(async (isContinuation = false, scriptToRegenerateIndex: number | null = null) => {
    if (!imageDescription) {
      alert("Please upload an image and wait for analysis to complete!");
      return;
    }

    setGenerating(true);
    
    try {
      let currentHistory: ConversationTurn[] = [];
      let prompt = '';

      if (scriptToRegenerateIndex !== null) {
        const originalUserTurn = conversationHistory.find(turn => turn.metadata?.scriptId === scripts[scriptToRegenerateIndex].id && turn.role === 'user');
        
        if (originalUserTurn) {
            prompt = `${originalUserTurn.parts[0].text}\n\nGenerate a DIFFERENT version than before.`;
            const historyIndex = conversationHistory.findIndex(turn => turn.metadata?.scriptId === scripts[scriptToRegenerateIndex].id && turn.role === 'user');
            currentHistory = conversationHistory.slice(0, historyIndex);
        } else {
             prompt = `Based on this image/context: ${imageDescription}\n${userContext ? `Additional context: ${userContext}` : ''}\n\nCreate an engaging ${scriptDuration}-second video script for a video generator. Format it with timestamps like:\n[0s] Scene description\n[2s] Next action\n[4s] Final moment\n\nMake it creative, fun, and perfect for ${scriptDuration}-second video content! Keep it concise with 3-4 scenes max. Generate a DIFFERENT version than before.`;
        }

      } else if (isContinuation) {
        const lastScriptContent = scripts[scripts.length - 1]?.content || '';
        prompt = `Continue the story from where we left off. Previous script:\n${lastScriptContent}\n\nCreate the next chapter with 3-4 new scenes for a ${scriptDuration}-second video.`;
        currentHistory = [...conversationHistory];
      } else {
        prompt = `Based on this image/context: ${imageDescription}\n${userContext ? `Additional context: ${userContext}` : ''}\n\nCreate an engaging ${scriptDuration}-second video script for a video generator. Format it with timestamps like:\n[0s] Scene description\n[2s] Next action\n[4s] Final moment\n\nMake it creative, fun, and perfect for ${scriptDuration}-second video content! Keep it concise with 3-4 scenes max.`;
        currentHistory = []; 
      }

      const userTurn: ConversationTurn = { role: 'user', parts: [{ text: prompt }] };
      const scriptContent = await generateScriptWithGemini([...currentHistory, userTurn]);
      
      const newScript: Script = {
        id: Date.now(),
        content: scriptContent,
        isContinuation: isContinuation && scriptToRegenerateIndex === null,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      
      userTurn.metadata = { scriptId: newScript.id };
      const modelTurn: ConversationTurn = { role: 'model', parts: [{ text: scriptContent }] };
      
      if (scriptToRegenerateIndex !== null) {
          const updatedScripts = [...scripts];
          updatedScripts[scriptToRegenerateIndex] = { ...newScript, isContinuation: scripts[scriptToRegenerateIndex].isContinuation };
          setScripts(updatedScripts);
          setConversationHistory([...currentHistory, userTurn, modelTurn]);
      } else {
          setScripts(prev => [...prev, newScript]);
          setConversationHistory(prev => [...prev, userTurn, modelTurn]);
      }

    } catch (error) {
      console.error("Error generating script:", error);
      alert("Error generating script. Please try again.");
    } finally {
      setGenerating(false);
    }
  }, [imageDescription, userContext, scripts, conversationHistory, scriptDuration]);
  
  const handleGenerateFullStory = async () => {
    if (!imageDescription) {
        alert("Please upload an image and wait for analysis to complete!");
        return;
    }
    setGeneratingStory(true);
    setFullStory('');
    setScripts([]);
    setShowStoryOptions(false);
    setIsUserWritingStory(false);
    try {
        const story = await generateFullStory(imageDescription, userContext);
        setFullStory(story);
    } catch (error) {
        console.error("Error generating full story:", error);
        alert("Error generating full story. Please try again.");
    } finally {
        setGeneratingStory(false);
    }
  };

  const handleStartUserStory = () => {
    setFullStory('');
    setScripts([]);
    setIsUserWritingStory(true);
    setShowStoryOptions(false);
  };

  const handleSplitStory = async () => {
    if (!fullStory) return;
    setGeneratingAllScripts(true);
    setScripts([]);
    try {
        const scriptContents = await splitStoryIntoScripts(fullStory, scriptDuration);
        const newScripts: Script[] = scriptContents.map((content, index) => ({
            id: Date.now() + index,
            content: content,
            isContinuation: index > 0,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }));
        setScripts(newScripts);
    } catch (error) {
        console.error("Error splitting story:", error);
        alert("Error splitting story into scripts. Please try again.");
    } finally {
        setGeneratingAllScripts(false);
    }
  };

  const handleGenerateStoryboard = async (scriptId: number) => {
    setStoryboardLoading(prev => ({ ...prev, [scriptId]: true }));
    const scriptIndex = scripts.findIndex(s => s.id === scriptId);
    if (scriptIndex === -1) {
        setStoryboardLoading(prev => ({ ...prev, [scriptId]: false }));
        return;
    };
  
    const scriptContent = scripts[scriptIndex].content;
    const sceneRegex = /\[\d+s\].*/g;
    const scenes = scriptContent.match(sceneRegex) || [];
    
    if (scenes.length === 0) {
        alert("Could not find any scenes in the script to generate a storyboard.");
        setStoryboardLoading(prev => ({ ...prev, [scriptId]: false }));
        return;
    }
  
    try {
      const imagePromises = scenes.map(scene => {
          const prompt = `${scene}. Style: cute, cinematic, high-quality photograph of iMagiTory.`;
          return generateStoryboardImage(prompt);
      });
      const generatedImages = await Promise.all(imagePromises);
      
      setScripts(prevScripts => {
        const newScripts = [...prevScripts];
        newScripts[scriptIndex].storyboard = generatedImages;
        return newScripts;
      });
  
    } catch (error) {
      console.error("Error generating storyboard:", error);
      alert("Failed to generate storyboard images. Please try again.");
    } finally {
      setStoryboardLoading(prev => ({ ...prev, [scriptId]: false }));
    }
  };

  const toggleListenPanel = (scriptId: number) => {
    if (audioState.scriptId === scriptId) {
      if (audioSourceRef.current) {
        audioSourceRef.current.stop();
        audioSourceRef.current = null;
      }
      setAudioState({ ...audioState, scriptId: null, isPlaying: false, isGenerating: false });
    } else {
      setAudioState({
        scriptId: scriptId,
        isGenerating: false,
        isPlaying: false,
        selectedVoice: 'Zephyr',
        error: null,
      });
    }
  };

  const handlePlayAudio = async (scriptContent: string) => {
    if (!audioContextRef.current) return;
    
    // Resume context if it's suspended
    if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
    }

    setAudioState(prev => ({ ...prev, isGenerating: true, error: null }));

    try {
      const base64Audio = await generateSpeech(scriptContent, audioState.selectedVoice);
      const audioData = decode(base64Audio);
      const audioBuffer = await decodeAndBufferAudio(audioData, audioContextRef.current, 24000, 1);
      
      if (audioSourceRef.current) {
        audioSourceRef.current.stop();
      }

      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContextRef.current.destination);
      source.onended = () => {
        setAudioState(prev => ({ ...prev, isPlaying: false }));
        audioSourceRef.current = null;
      };
      source.start();
      audioSourceRef.current = source;

      setAudioState(prev => ({ ...prev, isGenerating: false, isPlaying: true }));

    } catch (error) {
      console.error("Error generating or playing audio:", error);
      setAudioState(prev => ({ ...prev, isGenerating: false, error: "Could not generate audio." }));
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStates(prev => ({ ...prev, [id]: true }));
    setTimeout(() => {
      setCopiedStates(prev => ({ ...prev, [id]: false }));
    }, 2000);
  };

  const deleteScript = (scriptId: number) => {
    setScripts(scripts.filter(script => script.id !== scriptId));
  };

  const clearAll = () => {
    setImageData(null);
    setImagePreview(null);
    setImageDescription('');
    setUserContext('');
    setScripts([]);
    setConversationHistory([]);
    setFullStory('');
    setShowStoryOptions(false);
    setIsUserWritingStory(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const AllScriptsButton = () => (
    <div className="text-center mt-4">
      <button
        onClick={handleSplitStory}
        disabled={generatingAllScripts || !fullStory}
        className="flex items-center mx-auto gap-2 px-6 py-3 bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-full font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <FilmIcon className="w-5 h-5" />
        {generatingAllScripts ? 'Generating Scripts...' : '🎬 Generate All Scripts for Story'}
      </button>
    </div>
  );
  
  const bgClass = theme === 'light' 
    ? 'bg-gradient-to-br from-rose-50 via-purple-50 to-indigo-100' 
    : 'bg-gradient-to-br from-gray-900 via-indigo-900 to-purple-900';
  
  const cardClass = theme === 'light'
    ? 'bg-white/70 backdrop-blur-xl border border-white/30'
    : 'bg-gray-800/60 backdrop-blur-xl border border-white/10';

  const sectionClass = theme === 'light'
    ? 'bg-white/40 border border-purple-200/60'
    : 'bg-gray-900/40 border border-indigo-700/60';
  
  const textPrimaryClass = theme === 'light' ? 'text-indigo-900' : 'text-gray-100';
  const textSecondaryClass = theme === 'light' ? 'text-purple-800/90' : 'text-gray-300';
  const voices: ('Zephyr' | 'Kore' | 'Puck')[] = ['Zephyr', 'Kore', 'Puck'];

  return (
    <div className={`min-h-screen ${bgClass} text-gray-900 dark:text-gray-100 p-4 sm:p-8 transition-colors duration-300`}>
      <div className={`max-w-4xl mx-auto rounded-3xl shadow-2xl p-6 sm:p-10 relative ${cardClass}`}>
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="absolute top-4 right-4 p-3 rounded-full bg-white/30 dark:bg-gray-700/50 backdrop-blur-sm hover:scale-110 transition-transform focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <SunIcon className="w-5 h-5 text-yellow-400" /> : <MoonIcon className="w-5 h-5 text-indigo-500" />}
        </button>

        <header className="text-center mb-8">
          <div className="relative pb-16 sm:pb-20">
            {/* Original Title */}
            <div className="flex items-center justify-center gap-2 sm:gap-4">
              <SparklesIcon className="w-8 h-8 sm:w-10 sm:h-10 text-purple-400 opacity-80" />
              <h1 className="font-pacifico text-5xl sm:text-7xl font-bold bg-gradient-to-r from-purple-500 via-pink-500 to-orange-400 bg-clip-text text-transparent drop-shadow-lg">
                iMagiTory
              </h1>
              <SparklesIcon className="w-8 h-8 sm:w-10 sm:h-10 text-pink-400 opacity-80" />
            </div>
            {/* Reflection */}
            <div className="absolute top-full w-full opacity-50" style={{ transform: 'scaleY(-1)', WebkitMaskImage: 'linear-gradient(to top, black 20%, transparent 80%)', maskImage: 'linear-gradient(to top, black 20%, transparent 80%)' }}>
              <div className="flex items-center justify-center gap-2 sm:gap-4">
                <SparklesIcon className="w-8 h-8 sm:w-10 sm:h-10 text-purple-400 opacity-80" />
                <h1 className="font-pacifico text-5xl sm:text-7xl font-bold bg-gradient-to-r from-purple-500 via-pink-500 to-orange-400 bg-clip-text text-transparent drop-shadow-lg">
                  iMagiTory
                </h1>
                <SparklesIcon className="w-8 h-8 sm:w-10 sm:h-10 text-pink-400 opacity-80" />
              </div>
            </div>
          </div>
          <p className={`${textSecondaryClass} text-lg`}>
            Bring your creations to life with AI-generated video stories!
          </p>
        </header>

        <section className="text-center mb-6">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
            id="file-upload"
          />
          <label
            htmlFor="file-upload"
            className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-full font-semibold cursor-pointer shadow-md hover:shadow-lg hover:scale-105 transition-all"
          >
            <CameraIcon className="w-5 h-5" />
            Upload iMagiTory Photo
          </label>
        </section>

        {imagePreview && (
          <section className="mb-6 text-center">
            <img
              src={imagePreview}
              alt="Uploaded iMagiTory"
              className="max-w-md max-h-80 mx-auto rounded-2xl shadow-lg"
            />
          </section>
        )}

        {analyzing && (
          <div className={`${sectionClass} rounded-xl p-4 mb-6`}>
            <p className="text-center animate-pulse">🤖 AI analyzing your image...</p>
          </div>
        )}

        {imageDescription && !analyzing && (
          <div className={`${sectionClass} rounded-xl p-4 mb-6`}>
            <div className="flex justify-between items-start mb-2">
              <label className={`font-semibold ${textPrimaryClass}`}>🤖 AI Image Analysis:</label>
              <button
                onClick={() => copyToClipboard(imageDescription, 'desc')}
                className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 text-sm font-semibold flex items-center gap-1"
              >
                {copiedStates['desc'] ? <CheckIcon className="w-4 h-4 text-green-500"/> : <CopyIcon className="w-4 h-4"/>}
                {copiedStates['desc'] ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <p className={`${textSecondaryClass} leading-relaxed`}>{imageDescription}</p>
          </div>
        )}

        {imageDescription && (
          <>
            <div className={`${sectionClass} rounded-xl p-4 mb-6`}>
              <label className={`font-semibold block mb-2 ${textPrimaryClass}`}>
                📝 Add Your Context (Optional):
              </label>
              <textarea
                value={userContext}
                onChange={(e) => setUserContext(e.target.value)}
                placeholder="e.g., 'They're best friends going on a magical adventure to find the rainbow crystal'"
                className={`w-full bg-white/70 dark:bg-gray-800/80 border border-purple-200/50 dark:border-gray-600 rounded-lg p-3 resize-none focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-colors ${textSecondaryClass} placeholder:text-gray-400 dark:placeholder:text-gray-500`}
                rows={3}
              />
            </div>

            <div className={`mb-6 ${sectionClass} rounded-xl p-4`}>
              <label className={`font-semibold block mb-3 text-center ${textPrimaryClass}`}>Script Duration</label>
              <div className="flex justify-center bg-black/5 dark:bg-black/20 rounded-full p-1 max-w-xs mx-auto">
                {[6, 10, 15].map(duration => (
                  <button
                    key={duration}
                    onClick={() => setScriptDuration(duration)}
                    className={`w-full text-center px-4 py-1.5 rounded-full text-sm font-bold transition-all focus:outline-none ${
                      scriptDuration === duration
                        ? 'bg-indigo-500 text-white shadow'
                        : `bg-transparent ${textSecondaryClass} hover:bg-white/50 dark:hover:bg-white/10`
                    }`}
                  >
                    {duration}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 justify-center mb-8">
              <button
                onClick={() => generateScript(false)}
                disabled={generating || generatingStory || generatingAllScripts || showStoryOptions || isUserWritingStory}
                className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-full font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <SparklesIcon className="w-5 h-5" />
                {generating ? 'Generating...' : 'Generate Single Script'}
              </button>
              
              {!showStoryOptions && !isUserWritingStory && !fullStory && (
                <button
                  onClick={() => setShowStoryOptions(true)}
                  disabled={generating || generatingStory || generatingAllScripts}
                  className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-500 to-sky-500 text-white rounded-full font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <BookOpenIcon className="w-5 h-5" />
                  Write a Full Story
                </button>
              )}
              
              <button
                onClick={clearAll}
                className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-red-500 to-orange-500 text-white rounded-full font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all"
              >
                <Trash2Icon className="w-5 h-5" />
                Clear All
              </button>
            </div>
          </>
        )}

        {showStoryOptions && (
          <div className={`text-center mb-8 p-4 ${sectionClass} rounded-lg`}>
            <h3 className={`font-semibold mb-3 ${textPrimaryClass}`}>How would you like to create the story?</h3>
            <div className="flex flex-wrap gap-3 justify-center">
              <button onClick={handleGenerateFullStory} disabled={generatingStory} className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-500 to-sky-500 text-white rounded-full font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50">
                <SparklesIcon className="w-5 h-5" />
                Let AI Write It
              </button>
              <button onClick={handleStartUserStory} disabled={generatingStory} className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-emerald-500 text-white rounded-full font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50">
                <PencilIcon className="w-5 h-5" />
                Write My Own
              </button>
              <button onClick={() => setShowStoryOptions(false)} className={`px-4 py-2 bg-black/5 dark:bg-black/20 ${textPrimaryClass} rounded-full font-semibold hover:bg-black/10 dark:hover:bg-black/30 transition-colors`}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {generatingStory && (
            <div className={`${sectionClass} rounded-xl p-4 mb-6`}>
                <p className="text-center animate-pulse">📘 Our AI is writing a full story for you...</p>
            </div>
        )}
        
        {isUserWritingStory && (
           <div className="bg-green-500/10 dark:bg-green-900/30 rounded-xl p-4 mb-6 border-2 border-green-500/30 dark:border-green-700/50">
              <h2 className={`font-bold text-lg ${textPrimaryClass} mb-2`}>✍️ Write Your Story</h2>
              <textarea
                value={fullStory}
                onChange={(e) => setFullStory(e.target.value)}
                placeholder="Once upon a time, in a land filled with fluffy clouds..."
                className={`w-full bg-white/70 dark:bg-gray-800/80 border border-green-300 dark:border-gray-600 rounded-lg p-3 resize-y min-h-[150px] focus:ring-2 focus:ring-green-500 focus:outline-none transition-colors ${textSecondaryClass} placeholder:text-gray-400 dark:placeholder:text-gray-500`}
                rows={8}
                aria-label="Story input"
              />
              <AllScriptsButton />
           </div>
        )}


        {!isUserWritingStory && fullStory && (
            <div className="bg-blue-500/10 dark:bg-blue-900/30 rounded-xl p-4 mb-6 border-2 border-blue-500/30 dark:border-blue-700/50">
                <h2 className={`font-bold text-lg ${textPrimaryClass} mb-2`}>📘 Full Story</h2>
                <p className={`${textSecondaryClass} leading-relaxed whitespace-pre-wrap`}>{fullStory}</p>
                <AllScriptsButton />
            </div>
        )}
        
        <div className="space-y-4">
          {scripts.map((script, index) => (
            <div
              key={script.id}
              className={`${sectionClass} rounded-xl p-5 border-l-4 border-l-indigo-500 shadow-md`}
            >
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className={`font-bold text-lg ${textPrimaryClass}`}>
                    {script.isContinuation ? '➕ Continuation' : '🎬 Video Script'} #{index + 1}
                  </h3>
                  <span className="inline-block mt-1 px-3 py-1 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-xs rounded-full">
                    ✨ AI Generated at {script.timestamp}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => copyToClipboard(script.content, script.id.toString())}
                    className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 flex items-center gap-1 text-sm font-semibold"
                  >
                    {copiedStates[script.id] ? <CheckIcon className="w-4 h-4 text-green-500" /> : <CopyIcon className="w-4 h-4" />}
                    {copiedStates[script.id] ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    onClick={() => deleteScript(script.id)}
                    className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-200 flex items-center gap-1 text-sm font-semibold"
                    title="Delete this script"
                  >
                    <Trash2Icon className="w-4 h-4" />
                    Delete
                  </button>
                </div>
              </div>
              <div className="bg-white/60 dark:bg-gray-800/80 rounded-lg p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap border border-gray-200/50 dark:border-gray-600/50">
                {script.content}
              </div>
              <div className="mt-4 pt-4 border-t border-gray-200/80 dark:border-gray-600/60">
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => generateScript(true)}
                    disabled={generating || generatingStory || storyboardLoading[script.id]}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-pink-500 to-rose-500 text-white rounded-full text-sm font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <PlusIcon className="w-4 h-4" />
                    Continue Story
                  </button>
                  <button
                    onClick={() => generateScript(false, index)}
                    disabled={generating || generatingStory || storyboardLoading[script.id]}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-500 to-teal-500 text-white rounded-full text-sm font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <SparklesIcon className="w-4 h-4" />
                    {generating ? 'Regenerating...' : 'Regenerate'}
                  </button>
                  <button
                    onClick={() => handleGenerateStoryboard(script.id)}
                    disabled={generating || generatingStory || storyboardLoading[script.id] || !!script.storyboard}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-500 text-white rounded-full text-sm font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <FilmIcon className="w-4 h-4" />
                    {storyboardLoading[script.id] ? 'Generating...' : script.storyboard ? 'Storyboard Ready' : 'Generate Storyboard' }
                  </button>
                   <button
                    onClick={() => toggleListenPanel(script.id)}
                    disabled={generating || generatingStory}
                    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-sky-500 to-cyan-400 text-white rounded-full text-sm font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <HeadphoneIcon className="w-4 h-4" />
                    {audioState.scriptId === script.id ? 'Close' : 'Listen'}
                  </button>
                </div>
              </div>
              
              {audioState.scriptId === script.id && (
                <div className="mt-4 pt-4 border-t border-gray-200/80 dark:border-gray-600/60 transition-all duration-300 ease-in-out">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-4">
                    <div className="mb-2 sm:mb-0">
                      <h4 className={`font-semibold text-sm ${textPrimaryClass}`}>Select a Voice:</h4>
                      <div className="flex gap-4 mt-1">
                        {voices.map(voice => (
                          <label key={voice} className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name={`voice-${script.id}`}
                              value={voice}
                              checked={audioState.selectedVoice === voice}
                              onChange={() => setAudioState(prev => ({ ...prev, selectedVoice: voice }))}
                              className="form-radio h-4 w-4 text-indigo-600 border-gray-300 focus:ring-indigo-500"
                            />
                            <span className={`text-sm ${textSecondaryClass}`}>{voice}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={() => handlePlayAudio(script.content)}
                      disabled={audioState.isGenerating || audioState.isPlaying}
                      className="flex-shrink-0 flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-full text-sm font-semibold shadow-md hover:shadow-lg hover:scale-105 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {audioState.isGenerating ? <LoaderIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
                      {audioState.isGenerating ? 'Generating...' : audioState.isPlaying ? 'Playing...' : 'Play'}
                    </button>
                  </div>
                  {audioState.error && (
                    <p className="text-red-500 text-sm mt-2 text-center sm:text-left">{audioState.error}</p>
                  )}
                </div>
              )}

              {storyboardLoading[script.id] && (
                 <div className="mt-4 text-center text-sm text-gray-600 dark:text-gray-300 animate-pulse">
                    🎨 Generating storyboard images... this can take a moment.
                 </div>
              )}
              {script.storyboard && (
                <div className="mt-4">
                  <h4 className="font-semibold text-md mb-2">🎨 Storyboard:</h4>
                  <div className="flex gap-2 overflow-x-auto p-2 bg-white/50 dark:bg-gray-800/50 rounded-lg">
                    {script.storyboard.map((imageBase64, i) => (
                      <img 
                        key={i}
                        src={`data:image/png;base64,${imageBase64}`}
                        alt={`Storyboard scene ${i + 1}`}
                        className="h-32 w-auto rounded-md shadow-sm object-cover"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {scripts.length === 0 && !imagePreview && (
          <div className={`${sectionClass} rounded-xl p-8 text-center border-2 border-dashed border-purple-300/50 dark:border-indigo-500/50`}>
            <p className="text-lg italic text-purple-800/90 dark:text-gray-400">Upload a photo of your iMagiTory to get started! ✨</p>
          </div>
        )}
      </div>
    </div>
  );
}