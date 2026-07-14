import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import { Mic, Square, CheckCircle2, User, Stethoscope, Activity, Sparkles, AlertCircle } from 'lucide-react';
import { fetchSession, uploadAudio, completeSession, postSegment } from '../services/api';
import '../Visualizer.css';

const LiveTranscriptionPage = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const socketRef = useRef(null);
  const backendUrl = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
  const [session, setSession] = useState(null);
  const [transcript, setTranscript] = useState([]);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const transcriptEndRef = useRef(null);
  const recognitionRef = useRef(null);

  // Equalizer visualizer configuration arrays
  const waveBarsLeft = [...Array(14)];
  const waveBarsRight = [...Array(14)];

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  useEffect(() => {
    const loadSession = async () => {
      try {
        const { data } = await fetchSession(sessionId);
        setSession(data);
        setTranscript(data.segments || []);
      } catch (err) {
        setError('Unable to load session details.');
      }
    };
    loadSession();

    socketRef.current = io(backendUrl, { autoConnect: false });
    socketRef.current.connect();
    socketRef.current.emit('join-session', sessionId);
    socketRef.current.on('transcript-update', (update) => {
      setTranscript((list) => [...list, update]);
    });

    return () => socketRef.current?.disconnect();
  }, [sessionId, backendUrl]);

  const sendAudioChunks = async () => {
    if (!chunksRef.current.length) return;
    const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
    chunksRef.current = [];
    const formData = new FormData();
    formData.append('file', blob, `session-${sessionId}-${Date.now()}.webm`);
    try {
      await uploadAudio(sessionId, formData);
    } catch (err) {
      console.error('Upload failed', err);
    }
  };

  const startRecording = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        await sendAudioChunks();
      };
      recorder.start(1000);
      setRecording(true);

      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.onresult = (event) => {
          const lastResult = event.results[event.results.length - 1];
          if (lastResult.isFinal) {
            const text = lastResult[0].transcript;
            postSegment(sessionId, {
              speaker: 'Live (Unidentified)',
              text,
              timestamp: new Date().toISOString()
            }).catch(console.error);
          }
        };
        recognition.start();
        recognitionRef.current = recognition;
      }
    } catch (err) {
      setError('Microphone access denied. Please approve microphone permissions.');
    }
  };

  const stopRecording = async () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      await new Promise((resolve) => {
        const recorder = mediaRecorderRef.current;
        const originalOnStop = recorder.onstop;
        recorder.onstop = async (event) => {
          if (originalOnStop) await originalOnStop(event);
          resolve();
        };
        recorder.stop();
      });
    }
    if (recognitionRef.current) recognitionRef.current.stop();
    setRecording(false);
  };

  const handleComplete = async () => {
    setProcessing(true);
    try {
      if (recording) await stopRecording();
      await completeSession(sessionId);
      // Poll backend until SOAP note appears (background processing completes)
      const maxAttempts = 25;
      let attempts = 0;
      let loaded = false;
      while (attempts < maxAttempts && !loaded) {
        try {
          const { data } = await fetchSession(sessionId);
          if (data && data.soapNote && Object.keys(data.soapNote).length > 0) {
            loaded = true;
            break;
          }
        } catch (err) {
          // ignore and retry
        }
        attempts += 1;
        await new Promise((r) => setTimeout(r, 1000));
      }
      navigate(`/session/${sessionId}/summary`);
    } catch (err) {
      setError('AI summary synthesis failed. Check network or LLM APIs.');
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6 h-full flex flex-col max-h-[85vh] animate-in fade-in slide-in-from-bottom-4 duration-500 pb-12">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-4 bg-white">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border flex items-center gap-1 ${
              recording 
                ? 'bg-red-50 text-red-600 border-red-150 animate-pulse' 
                : 'bg-medical-50 text-medical-700 border-medical-100'
            }`}>
              <Activity size={12} className={recording ? "animate-pulse" : ""} />
              {recording ? 'Active Recording' : 'Standby Mode'}
            </span>
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Clinical Dialogue Capture</h1>
          <p className="text-slate-550 font-medium">Patient: <strong className="text-slate-800">{session?.patientName}</strong></p>
        </div>
        
        <div className="flex gap-2 w-full sm:w-auto">
          <button 
            onClick={recording ? stopRecording : startRecording}
            className={`btn-primary flex items-center justify-center gap-2 flex-1 sm:flex-none ${recording ? 'bg-red-500 hover:bg-red-600 focus:ring-red-500' : ''}`}
          >
            {recording ? <Square size={18} fill="currentColor" /> : <Mic size={18} />}
            {recording ? 'Stop Recording' : 'Start Recording'}
          </button>
          
          <button 
            onClick={handleComplete} 
            disabled={processing || session?.sessionStatus === 'completed'}
            className="bg-slate-850 text-white px-5 py-2.5 rounded-xl font-bold shadow-md hover:bg-slate-950 hover:shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 flex-1 sm:flex-none transition-all"
          >
            {processing ? (
              <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></span>
            ) : (
              <CheckCircle2 size={18} />
            )}
            {processing ? 'Processing AI...' : 'Finalize & Compile'}
          </button>
        </div>
      </header>

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm font-semibold border border-red-100 flex items-center gap-2">
          <AlertCircle size={20} />
          {error}
        </div>
      )}

      {/* Unique AI Organic Aura Visualizer */}
      <div className={`card overflow-hidden transition-all duration-500 border border-slate-200 shadow-lg relative ${
        recording 
          ? 'bg-slate-950 border-slate-850 shadow-medical-500/10' 
          : 'bg-gradient-to-br from-slate-50 to-white'
      }`}>
        <div className="absolute inset-0 bg-radial-grid opacity-10 pointer-events-none"></div>
        <div className="h-64 flex items-center justify-center relative overflow-hidden">
          
          {/* Symmetrical Left Wave Wing */}
          <div className="absolute left-6 md:left-24 flex items-center gap-1 h-32 select-none">
            {recording ? (
              waveBarsLeft.map((_, i) => (
                <div 
                  key={i} 
                  className="w-1 bg-gradient-to-t from-medical-500 to-blue-400 rounded-full animate-eq-wing shadow-md shadow-medical-500/20" 
                  style={{ 
                    height: `${Math.max(10, Math.random() * 80)}px`, 
                    animationDelay: `${i * 0.08}s`,
                    animationDuration: `${0.6 + Math.random() * 0.8}s`
                  }}
                />
              ))
            ) : (
              <div className="w-8 border-b-2 border-slate-350 border-dashed"></div>
            )}
          </div>

          {/* Central organic animated AI orb */}
          <div className="relative flex items-center justify-center z-10 scale-95 md:scale-100">
            
            {/* Symmetrical Ripple waves when active */}
            {recording && (
              <>
                <div className="absolute w-44 h-44 rounded-full border border-blue-500/20 animate-ai-ripple pointer-events-none" style={{ animationDelay: '0s' }}></div>
                <div className="absolute w-44 h-44 rounded-full border border-medical-500/10 animate-ai-ripple pointer-events-none" style={{ animationDelay: '0.9s' }}></div>
                <div className="absolute w-44 h-44 rounded-full border border-violet-500/10 animate-ai-ripple pointer-events-none" style={{ animationDelay: '1.8s' }}></div>
              </>
            )}

            {/* Glowing Aura Spheres */}
            <div className={`w-32 h-32 rounded-full flex items-center justify-center transition-all duration-500 relative border ${
              recording 
                ? 'bg-black border-slate-800 shadow-[0_0_50px_rgba(2,132,199,0.35)]' 
                : 'bg-white border-slate-200 shadow-inner'
            }`}>
              
              {/* Organic gradient layers in orb */}
              <div className={`absolute inset-0.5 rounded-full overflow-hidden transition-all duration-500 ${
                recording ? 'opacity-90 blur-sm' : 'opacity-10 blur-none'
              }`}>
                <div className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-medical-600 to-cyan-400 mix-blend-screen animate-ai-blob-1 -left-2 -top-2"></div>
                <div className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-violet-600 to-fuchsia-400 mix-blend-screen animate-ai-blob-2 -right-2 -bottom-2"></div>
                <div className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-blue-500 to-teal-400 mix-blend-screen animate-ai-blob-3 left-3 top-3"></div>
              </div>

              {/* Glassmorphism shielding ring */}
              <div className="absolute inset-0 rounded-full border border-white/10 backdrop-blur-[1px] pointer-events-none"></div>

              {/* Central microphone icon core */}
              <div className="relative flex flex-col items-center z-20">
                <Mic size={32} className={`transition-all duration-500 ${
                  recording ? 'text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.7)] animate-ai-core-pulse' : 'text-slate-450'
                }`} />
                {recording && (
                  <span className="text-[8px] font-bold uppercase tracking-wider text-cyan-300 mt-1 drop-shadow-[0_0_5px_rgba(0,255,255,0.5)]">
                    listening
                  </span>
                )}
              </div>
            </div>

          </div>

          {/* Symmetrical Right Wave Wing */}
          <div className="absolute right-6 md:right-24 flex items-center gap-1 h-32 select-none">
            {recording ? (
              waveBarsRight.map((_, i) => (
                <div 
                  key={i} 
                  className="w-1 bg-gradient-to-t from-blue-400 to-medical-500 rounded-full animate-eq-wing shadow-md shadow-medical-500/20" 
                  style={{ 
                    height: `${Math.max(10, Math.random() * 80)}px`, 
                    animationDelay: `${i * 0.08}s`,
                    animationDuration: `${0.6 + Math.random() * 0.8}s`
                  }}
                />
              ))
            ) : (
              <div className="w-8 border-b-2 border-slate-350 border-dashed"></div>
            )}
          </div>

        </div>
        
        {/* Caption footer inside card */}
        <div className={`p-4 text-center border-t transition-colors duration-500 ${
          recording ? 'bg-slate-900 border-slate-850' : 'bg-slate-50 border-slate-150'
        }`}>
          <p className={`text-xs font-bold flex items-center justify-center gap-1.5 ${recording ? 'text-slate-300' : 'text-slate-500'}`}>
            <Sparkles size={13} className={recording ? 'text-cyan-300 animate-spin-slow' : 'text-slate-400'} />
            {recording 
              ? 'MediVoice AI is listening and isolating individual diarized speakers...' 
              : 'Voice Diarization System Standby. Click "Start Recording" to capture dialogue.'}
          </p>
        </div>
      </div>

      {/* Transcript Chat Window */}
      <div className="card flex-1 overflow-hidden flex flex-col p-0 border border-slate-200 shadow-sm bg-white">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
          <h3 className="font-bold text-slate-800 text-sm">Consultation Dialogue stream</h3>
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 space-y-6 transcript-window bg-slate-50/30">
          {transcript.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-slate-450">
              <Mic size={48} className="mb-3 text-slate-250 animate-pulse" />
              <p className="font-bold text-sm">Transcripts will load here in real-time</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm text-center">Speech elements translate dynamically. Final speaker identities sync when completed.</p>
            </div>
          )}
          
          {transcript.map((line, index) => {
            const isDoctor = line.speaker === 'Doctor';
            return (
              <div key={index} className={`flex gap-4 max-w-[85%] animate-in fade-in slide-in-from-bottom-2 duration-300 ${isDoctor ? 'ml-auto flex-row-reverse' : ''}`}>
                <div className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-white shadow-sm flex-shrink-0 ${isDoctor ? 'bg-medical-500' : 'bg-slate-450'}`}>
                  {isDoctor ? <Stethoscope size={20} /> : <User size={20} />}
                </div>
                <div className={`flex flex-col gap-1 ${isDoctor ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700">{line.speaker}</span>
                    <span className="text-[10px] text-slate-400 font-semibold">{new Date(line.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                  </div>
                  <div className={`px-5 py-3 rounded-2xl shadow-sm text-sm font-semibold leading-relaxed text-slate-800 ${
                    isDoctor 
                      ? 'bg-medical-50 border border-medical-100 rounded-tr-sm' 
                      : 'bg-white border border-slate-100 rounded-tl-sm'
                  }`}>
                    {line.text}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={transcriptEndRef} />
        </div>
      </div>
    </div>
  );
};

export default LiveTranscriptionPage;
