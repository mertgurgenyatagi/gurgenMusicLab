/**
 * gurgenMusicLab - Audio Engine, Arrangement System & UI Controller
 * Zero-latency Web Audio API synthesizer with recording capabilities
 */

// ============================================
// Storage Manager
// ============================================

class StorageManager {
    constructor() {
        this.storageKey = 'gurgenMusicLab_data';
    }

    load() {
        try {
            const data = localStorage.getItem(this.storageKey);
            return data ? JSON.parse(data) : { arrangements: [], settings: this.getDefaultSettings() };
        } catch (e) {
            console.error('Failed to load data:', e);
            return { arrangements: [], settings: this.getDefaultSettings() };
        }
    }

    save(data) {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(data));
        } catch (e) {
            console.error('Failed to save data:', e);
        }
    }

    getDefaultSettings() {
        return {
            masterVolume: 75,
            leadVolume: 75,
            bassVolume: 75,
            drumsVolume: 75,
            metronomeVolume: 50,
            synthKeyBindings: {
                0: 'a', 1: 'w', 2: 's', 3: 'e', 4: 'd', 5: 'f',
                6: 't', 7: 'g', 8: 'y', 9: 'h', 10: 'u', 11: 'j', 12: 'k'
            },
            drumKeyBindings: {
                kick: 's', snare: 'j', hihat: 'k', crash: 'l'
            }
        };
    }
}


// ============================================
// Audio Engine
// ============================================

class AudioEngine {
    constructor() {
        this.context = null;
        this.masterGain = null;
        this.leadGain = null;
        this.bassGain = null;
        this.drumsGain = null;
        this.metronomeGain = null;
        this.analyser = null;
        
        this.activeOscillators = new Map();
        
        this.volumes = {
            master: 0.75,
            lead: 0.75,
            bass: 0.75,
            drums: 0.75,
            metronome: 0.50
        };
        
        this.noteFrequencies = this.generateNoteFrequencies();
        this.initialized = false;
    }
    
    generateNoteFrequencies() {
        const A4 = 440;
        const notes = {};
        const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        
        for (let octave = 0; octave <= 8; octave++) {
            for (let i = 0; i < 12; i++) {
                const noteName = noteNames[i] + octave;
                const semitonesFromA4 = (octave - 4) * 12 + (i - 9);
                notes[noteName] = A4 * Math.pow(2, semitonesFromA4 / 12);
            }
        }
        
        return notes;
    }
    
    async init() {
        if (this.initialized) return;
        
        try {
            this.context = new (window.AudioContext || window.webkitAudioContext)();
            
            // Create analyser for visualization
            this.analyser = this.context.createAnalyser();
            this.analyser.fftSize = 256;
            
            // Create gain nodes
            this.masterGain = this.context.createGain();
            this.masterGain.connect(this.analyser);
            this.analyser.connect(this.context.destination);
            this.masterGain.gain.value = this.volumes.master;
            
            this.leadGain = this.context.createGain();
            this.leadGain.connect(this.masterGain);
            this.leadGain.gain.value = this.volumes.lead;
            
            this.bassGain = this.context.createGain();
            this.bassGain.connect(this.masterGain);
            this.bassGain.gain.value = this.volumes.bass;
            
            this.drumsGain = this.context.createGain();
            this.drumsGain.connect(this.masterGain);
            this.drumsGain.gain.value = this.volumes.drums;
            
            this.metronomeGain = this.context.createGain();
            this.metronomeGain.connect(this.masterGain);
            this.metronomeGain.gain.value = this.volumes.metronome;
            
            this.initialized = true;
            console.log('Audio engine initialized');
        } catch (e) {
            console.error('Failed to initialize audio engine:', e);
        }
    }
    
    getAnalyserData() {
        if (!this.analyser) return new Uint8Array(128);
        const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteFrequencyData(dataArray);
        return dataArray;
    }
    
    setVolume(channel, value) {
        this.volumes[channel] = value;
        
        if (!this.initialized) return;
        
        const gainNode = {
            master: this.masterGain,
            lead: this.leadGain,
            bass: this.bassGain,
            drums: this.drumsGain,
            metronome: this.metronomeGain
        }[channel];
        
        if (gainNode) {
            gainNode.gain.value = value;
        }
    }
    
    playSynthNote(note, type = 'lead') {
        if (!this.initialized) return;
        
        const key = `${type}-${note}`;
        if (this.activeOscillators.has(key)) return;
        
        const frequency = this.noteFrequencies[note];
        if (!frequency) return;
        
        const oscillator = this.context.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        
        // Create envelope gain to prevent click/scratch
        const envelopeGain = this.context.createGain();
        envelopeGain.gain.setValueAtTime(0, this.context.currentTime);
        envelopeGain.gain.linearRampToValueAtTime(1, this.context.currentTime + 0.01); // 10ms attack
        
        const targetGain = type === 'lead' ? this.leadGain : this.bassGain;
        oscillator.connect(envelopeGain);
        envelopeGain.connect(targetGain);
        oscillator.start(0);
        
        this.activeOscillators.set(key, { oscillator, envelopeGain });
    }
    
    stopSynthNote(note, type = 'lead') {
        const key = `${type}-${note}`;
        const oscData = this.activeOscillators.get(key);
        
        if (oscData) {
            const { oscillator, envelopeGain } = oscData;
            const now = this.context.currentTime;
            // Fade out to prevent click
            envelopeGain.gain.cancelScheduledValues(now);
            envelopeGain.gain.setValueAtTime(envelopeGain.gain.value, now);
            envelopeGain.gain.linearRampToValueAtTime(0, now + 0.02); // 20ms release
            
            // Stop after fade out
            setTimeout(() => {
                try {
                    oscillator.stop();
                    oscillator.disconnect();
                    envelopeGain.disconnect();
                } catch (e) {}
            }, 25);
            
            this.activeOscillators.delete(key);
        }
    }
    
    playDrum(type) {
        if (!this.initialized) return;
        
        const now = this.context.currentTime;
        
        switch (type) {
            case 'kick': this.playKick(now); break;
            case 'snare': this.playSnare(now); break;
            case 'hihat': this.playHiHat(now); break;
            case 'crash': this.playCrash(now); break;
        }
    }
    
    playKick(time) {
        const osc = this.context.createOscillator();
        const gain = this.context.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);
        
        gain.gain.setValueAtTime(1, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.4);
        
        osc.connect(gain);
        gain.connect(this.drumsGain);
        
        osc.start(time);
        osc.stop(time + 0.4);
    }
    
    playSnare(time) {
        const noiseBuffer = this.createNoiseBuffer(0.2);
        const noise = this.context.createBufferSource();
        noise.buffer = noiseBuffer;
        
        const noiseFilter = this.context.createBiquadFilter();
        noiseFilter.type = 'highpass';
        noiseFilter.frequency.value = 1000;
        
        const noiseGain = this.context.createGain();
        noiseGain.gain.setValueAtTime(0.8, time);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
        
        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(this.drumsGain);
        
        const osc = this.context.createOscillator();
        const oscGain = this.context.createGain();
        
        osc.type = 'triangle';
        osc.frequency.value = 180;
        
        oscGain.gain.setValueAtTime(0.7, time);
        oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        
        osc.connect(oscGain);
        oscGain.connect(this.drumsGain);
        
        noise.start(time);
        noise.stop(time + 0.2);
        osc.start(time);
        osc.stop(time + 0.1);
    }
    
    playHiHat(time) {
        const noiseBuffer = this.createNoiseBuffer(0.1);
        const noise = this.context.createBufferSource();
        noise.buffer = noiseBuffer;
        
        const filter = this.context.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 7000;
        
        const gain = this.context.createGain();
        gain.gain.setValueAtTime(0.4, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
        
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.drumsGain);
        
        noise.start(time);
        noise.stop(time + 0.1);
    }
    
    playCrash(time) {
        const noiseBuffer = this.createNoiseBuffer(1.5);
        const noise = this.context.createBufferSource();
        noise.buffer = noiseBuffer;
        
        const lpFilter = this.context.createBiquadFilter();
        lpFilter.type = 'lowpass';
        lpFilter.frequency.value = 12000;
        
        const hpFilter = this.context.createBiquadFilter();
        hpFilter.type = 'highpass';
        hpFilter.frequency.value = 3000;
        
        const gain = this.context.createGain();
        gain.gain.setValueAtTime(0.5, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 1.5);
        
        noise.connect(hpFilter);
        hpFilter.connect(lpFilter);
        lpFilter.connect(gain);
        gain.connect(this.drumsGain);
        
        noise.start(time);
        noise.stop(time + 1.5);
    }
    
    playMetronomeClick(accent = false) {
        if (!this.initialized) return;
        
        const time = this.context.currentTime;
        const osc = this.context.createOscillator();
        const gain = this.context.createGain();
        
        osc.type = 'sine';
        osc.frequency.value = accent ? 1200 : 800;
        
        gain.gain.setValueAtTime(accent ? 0.5 : 0.3, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
        
        osc.connect(gain);
        gain.connect(this.metronomeGain);
        
        osc.start(time);
        osc.stop(time + 0.05);
    }
    
    createNoiseBuffer(duration) {
        const sampleRate = this.context.sampleRate;
        const bufferSize = sampleRate * duration;
        const buffer = this.context.createBuffer(1, bufferSize, sampleRate);
        const data = buffer.getChannelData(0);
        
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        
        return buffer;
    }
    
    stopAllNotes() {
        for (const [key, oscData] of this.activeOscillators) {
            try {
                if (oscData.oscillator) {
                    const { oscillator, envelopeGain } = oscData;
                    const now = this.context.currentTime;
                    envelopeGain.gain.cancelScheduledValues(now);
                    envelopeGain.gain.setValueAtTime(0, now);
                    oscillator.stop(now + 0.01);
                } else {
                    oscData.stop(0);
                    oscData.disconnect();
                }
            } catch (e) {}
        }
        this.activeOscillators.clear();
    }
}


// ============================================
// Visualizer
// ============================================

class Visualizer {
    constructor(audioEngine) {
        this.audio = audioEngine;
        this.canvases = {};
        this.contexts = {};
        this.animationId = null;
        this.accentColor = '#910068';
    }
    
    async init() {
        // Ensure audio engine is initialized for analyser
        await this.audio.init();
        
        // Only instrument visualizers (removed arrangement-visualizer)
        const canvasIds = ['lead-visualizer', 'bass-visualizer', 'drums-visualizer'];
        
        canvasIds.forEach(id => {
            const canvas = document.getElementById(id);
            if (canvas) {
                this.canvases[id] = canvas;
                this.contexts[id] = canvas.getContext('2d');
                // Resize after a short delay to ensure layout is complete
                setTimeout(() => this.resizeCanvas(canvas), 100);
            }
        });
        
        window.addEventListener('resize', () => {
            Object.values(this.canvases).forEach(canvas => this.resizeCanvas(canvas));
        });
        
        // Start animation loop
        this.animate();
    }
    
    resizeCanvas(canvas) {
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            canvas.width = rect.width * window.devicePixelRatio;
            canvas.height = rect.height * window.devicePixelRatio;
        }
    }
    
    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        
        // Only draw if audio is initialized and has analyser
        if (!this.audio.initialized || !this.audio.analyser) return;
        
        // Get time domain data (waveform) instead of frequency data
        const bufferLength = this.audio.analyser.fftSize;
        const dataArray = new Uint8Array(bufferLength);
        this.audio.analyser.getByteTimeDomainData(dataArray);
        
        Object.keys(this.canvases).forEach(id => {
            this.drawWaveform(id, dataArray);
        });
    }
    
    drawWaveform(canvasId, dataArray) {
        const canvas = this.canvases[canvasId];
        const ctx = this.contexts[canvasId];
        if (!canvas || !ctx) return;
        
        const width = canvas.width;
        const height = canvas.height;
        
        ctx.clearRect(0, 0, width, height);
        
        // Draw waveform line
        ctx.lineWidth = 2 * window.devicePixelRatio;
        ctx.strokeStyle = this.accentColor;
        ctx.beginPath();
        
        const sliceWidth = width / dataArray.length;
        let x = 0;
        
        for (let i = 0; i < dataArray.length; i++) {
            // Convert byte (0-255) to normalized value (-1 to 1)
            const v = dataArray[i] / 128.0;
            const y = (v * height) / 2;
            
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
            
            x += sliceWidth;
        }
        
        ctx.lineTo(width, height / 2);
        ctx.stroke();
    }
    
    stop() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
    }
}


// ============================================
// Arrangement Manager
// ============================================

class ArrangementManager {
    constructor(audioEngine, storage) {
        this.audio = audioEngine;
        this.storage = storage;
        this.arrangements = [];
        this.currentArrangement = null;
        this.isPlaying = false;
        this.isRecording = false;
        this.metronomeEnabled = false;
        this.playbackStartTime = 0;
        this.playbackPosition = 0;
        this.recordingStartTime = 0;
        this.currentRecordingEvents = [];
        this.recordingInstrument = 'lead';
        this.recordingQuantize = 'none';
        this.scheduledEvents = [];
        this.metronomeInterval = null;
        this.playbackInterval = null;
        this.deleteTargetId = null;
        
        this.load();
    }
    
    load() {
        const data = this.storage.load();
        this.arrangements = data.arrangements || [];
    }
    
    save() {
        const data = this.storage.load();
        data.arrangements = this.arrangements;
        this.storage.save(data);
    }
    
    createArrangement(name, bpm, timeSignature) {
        const arrangement = {
            id: Date.now().toString(),
            name: name || `Arrangement ${this.arrangements.length + 1}`,
            bpm: bpm || 120,
            timeSignature: timeSignature || 4,
            recordings: [],
            createdAt: Date.now()
        };
        
        this.arrangements.push(arrangement);
        this.save();
        return arrangement;
    }
    
    deleteArrangement(id) {
        this.arrangements = this.arrangements.filter(a => a.id !== id);
        if (this.currentArrangement && this.currentArrangement.id === id) {
            this.currentArrangement = null;
        }
        this.save();
    }
    
    selectArrangement(id) {
        this.stop();
        this.currentArrangement = this.arrangements.find(a => a.id === id);
        return this.currentArrangement;
    }
    
    updateArrangement(updates) {
        if (!this.currentArrangement) return;
        
        Object.assign(this.currentArrangement, updates);
        this.save();
    }
    
    getBeatsPerBar() {
        return this.currentArrangement ? this.currentArrangement.timeSignature : 4;
    }
    
    getBeatDuration() {
        if (!this.currentArrangement) return 0.5;
        return 60 / this.currentArrangement.bpm;
    }
    
    getBarDuration() {
        return this.getBeatDuration() * this.getBeatsPerBar();
    }
    
    startCountdown(onComplete) {
        const beatsPerBar = this.getBeatsPerBar();
        const beatDuration = this.getBeatDuration();
        const totalBeats = beatsPerBar * 2; // 2 bar countdown
        
        let currentBeat = 0;
        
        const countdownOverlay = document.getElementById('countdown-overlay');
        const countdownBeat = document.getElementById('countdown-beat');
        const countdownBar = document.getElementById('countdown-bar');
        
        countdownOverlay.classList.remove('hidden');
        
        const tick = () => {
            if (currentBeat >= totalBeats) {
                countdownOverlay.classList.add('hidden');
                onComplete();
                return;
            }
            
            // Show countdown descending: 8, 7, 6, 5, 4, 3, 2, 1 for 4/4
            const remainingBeats = totalBeats - currentBeat;
            const barNumber = Math.floor(currentBeat / beatsPerBar) + 1;
            
            countdownBeat.textContent = remainingBeats;
            countdownBar.textContent = `Bar ${barNumber} of 2`;
            
            // Play metronome click (accent on first beat of each bar)
            const beatInBar = (currentBeat % beatsPerBar);
            this.audio.playMetronomeClick(beatInBar === 0);
            
            currentBeat++;
            setTimeout(tick, beatDuration * 1000);
        };
        
        tick();
    }
    
    startRecording(instrument, quantize) {
        if (!this.currentArrangement) return;
        
        this.recordingInstrument = instrument;
        this.recordingQuantize = quantize;
        
        this.startCountdown(() => {
            this.isRecording = true;
            this.recordingStartTime = Date.now();
            this.currentRecordingEvents = [];
            
            document.getElementById('recording-indicator').classList.remove('hidden');
            document.getElementById('record-btn').classList.add('active');
            
            // Show stop recording button on the current instrument page
            const stopBtn = document.getElementById(`stop-recording-${instrument}`);
            if (stopBtn) stopBtn.classList.remove('hidden');
            
            // Flash red to indicate recording has started
            const flash = document.createElement('div');
            flash.className = 'recording-started-flash';
            document.body.appendChild(flash);
            setTimeout(() => flash.remove(), 500);
            
            // Start playback of existing recordings while recording
            this.startPlaybackDuringRecording();
            
            // Start metronome during recording
            if (this.metronomeEnabled) {
                this.startMetronome();
            }
        });
    }
    
    startPlaybackDuringRecording() {
        if (!this.currentArrangement) return;
        
        this.playbackStartTime = Date.now();
        this.scheduleRecordingPlayback();
    }
    
    scheduleRecordingPlayback() {
        // Play back all non-muted recordings
        this.currentArrangement.recordings.forEach(recording => {
            if (recording.muted) return;
            
            recording.events.forEach(event => {
                this.scheduledEvents.push({
                    time: event.time,
                    type: event.type,
                    data: event.data,
                    instrument: recording.instrument
                });
            });
        });
        
        // Sort by time
        this.scheduledEvents.sort((a, b) => a.time - b.time);
        
        // Start playback loop
        this.playbackInterval = setInterval(() => this.processPlaybackEvents(), 10);
    }
    
    processPlaybackEvents() {
        const currentTime = (Date.now() - this.playbackStartTime) / 1000;
        
        while (this.scheduledEvents.length > 0 && this.scheduledEvents[0].time <= currentTime) {
            const event = this.scheduledEvents.shift();
            this.playEvent(event);
        }
    }
    
    playEvent(event) {
        if (event.type === 'noteOn') {
            if (event.instrument === 'drums') {
                this.audio.playDrum(event.data.drum);
            } else {
                this.audio.playSynthNote(event.data.note, event.instrument);
            }
        } else if (event.type === 'noteOff') {
            if (event.instrument !== 'drums') {
                this.audio.stopSynthNote(event.data.note, event.instrument);
            }
        }
    }
    
    recordEvent(type, data) {
        if (!this.isRecording) return;
        
        let time = (Date.now() - this.recordingStartTime) / 1000;
        
        // Apply quantization if enabled
        if (this.recordingQuantize === 'quarter' && type === 'noteOn') {
            const beatDuration = this.getBeatDuration();
            time = Math.round(time / beatDuration) * beatDuration;
        }
        
        this.currentRecordingEvents.push({ type, data, time });
    }
    
    stopRecording() {
        if (!this.isRecording) return null;
        
        this.isRecording = false;
        this.stopPlaybackDuringRecording();
        this.stopMetronome();
        
        document.getElementById('recording-indicator').classList.add('hidden');
        document.getElementById('record-btn').classList.remove('active');
        
        // Hide all stop recording buttons
        document.querySelectorAll('.stop-recording-floating').forEach(el => el.classList.add('hidden'));
        
        // Calculate duration
        const duration = (Date.now() - this.recordingStartTime) / 1000;
        
        // Create recording object
        const recording = {
            id: Date.now().toString(),
            instrument: this.recordingInstrument,
            quantized: this.recordingQuantize !== 'none',
            duration: duration,
            events: this.currentRecordingEvents,
            muted: false,
            solo: false,
            createdAt: Date.now()
        };
        
        this.currentArrangement.recordings.push(recording);
        this.save();
        
        this.currentRecordingEvents = [];
        
        return recording;
    }
    
    stopPlaybackDuringRecording() {
        if (this.playbackInterval) {
            clearInterval(this.playbackInterval);
            this.playbackInterval = null;
        }
        this.scheduledEvents = [];
        this.audio.stopAllNotes();
    }
    
    startMetronome() {
        if (this.metronomeInterval) return;
        
        const beatDuration = this.getBeatDuration();
        const beatsPerBar = this.getBeatsPerBar();
        let beatCount = 0;
        
        this.audio.playMetronomeClick(true); // First beat accent
        beatCount++;
        
        this.metronomeInterval = setInterval(() => {
            const isAccent = beatCount % beatsPerBar === 0;
            this.audio.playMetronomeClick(isAccent);
            beatCount++;
        }, beatDuration * 1000);
    }
    
    stopMetronome() {
        if (this.metronomeInterval) {
            clearInterval(this.metronomeInterval);
            this.metronomeInterval = null;
        }
    }
    
    toggleMetronome() {
        this.metronomeEnabled = !this.metronomeEnabled;
        return this.metronomeEnabled;
    }
    
    play() {
        if (!this.currentArrangement || this.currentArrangement.recordings.length === 0) return;
        
        this.isPlaying = true;
        this.playbackStartTime = Date.now();
        this.playbackPosition = 0;
        
        // Check for solo tracks
        const hasSolo = this.currentArrangement.recordings.some(r => r.solo);
        
        // Schedule all events from non-muted recordings
        this.currentArrangement.recordings.forEach(recording => {
            // Skip if muted, or if there's a solo and this isn't it
            if (recording.muted) return;
            if (hasSolo && !recording.solo) return;
            
            recording.events.forEach(event => {
                this.scheduledEvents.push({
                    time: event.time,
                    type: event.type,
                    data: event.data,
                    instrument: recording.instrument
                });
            });
        });
        
        // Sort by time
        this.scheduledEvents.sort((a, b) => a.time - b.time);
        
        // Calculate total duration
        const maxDuration = Math.max(...this.currentArrangement.recordings.map(r => r.duration));
        
        // Start playback loop
        this.playbackInterval = setInterval(() => {
            this.processPlaybackEvents();
            this.updatePlaybackTime();
            
            // Check if playback is complete
            const currentTime = (Date.now() - this.playbackStartTime) / 1000;
            if (currentTime >= maxDuration && this.scheduledEvents.length === 0) {
                this.stop();
            }
        }, 10);
        
        // Start metronome if enabled
        if (this.metronomeEnabled) {
            this.startMetronome();
        }
        
        document.getElementById('play-btn').classList.add('active');
    }
    
    stop() {
        this.isPlaying = false;
        this.isRecording = false;
        
        if (this.playbackInterval) {
            clearInterval(this.playbackInterval);
            this.playbackInterval = null;
        }
        
        this.stopMetronome();
        this.scheduledEvents = [];
        this.audio.stopAllNotes();
        
        document.getElementById('play-btn')?.classList.remove('active');
        document.getElementById('record-btn')?.classList.remove('active');
        document.getElementById('recording-indicator')?.classList.add('hidden');
        
        this.updatePlaybackTime(0);
    }
    
    updatePlaybackTime(time) {
        const display = document.getElementById('playback-time');
        if (!display) return;
        
        const currentTime = time !== undefined ? time : (Date.now() - this.playbackStartTime) / 1000;
        const minutes = Math.floor(currentTime / 60);
        const seconds = Math.floor(currentTime % 60);
        const ms = Math.floor((currentTime % 1) * 10);
        
        display.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}.${ms}`;
    }
    
    deleteRecording(recordingId) {
        if (!this.currentArrangement) return;
        
        this.currentArrangement.recordings = this.currentArrangement.recordings.filter(
            r => r.id !== recordingId
        );
        this.save();
    }
    
    toggleMute(recordingId) {
        const recording = this.currentArrangement?.recordings.find(r => r.id === recordingId);
        if (recording) {
            recording.muted = !recording.muted;
            this.save();
        }
        return recording?.muted;
    }
    
    toggleSolo(recordingId) {
        const recording = this.currentArrangement?.recordings.find(r => r.id === recordingId);
        if (recording) {
            recording.solo = !recording.solo;
            this.save();
        }
        return recording?.solo;
    }
}


// ============================================
// UI Controller
// ============================================

class UIController {
    constructor(audioEngine, arrangementManager, storage) {
        this.audio = audioEngine;
        this.arrangements = arrangementManager;
        this.storage = storage;
        this.currentPage = 'arrangement';
        
        // Load keybindings from storage or use defaults
        this.loadKeyBindings();
        
        this.noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'C'];
        this.keyNames = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K'];
        
        this.pressedKeys = new Set();
        this.listeningInput = null;
    }
    
    loadKeyBindings() {
        const data = this.storage.load();
        const settings = data.settings || this.storage.getDefaultSettings();
        
        // Build reverse map: key -> noteIndex
        this.synthKeyMap = {};
        const synthBindings = settings.synthKeyBindings || this.storage.getDefaultSettings().synthKeyBindings;
        for (const [noteIndex, key] of Object.entries(synthBindings)) {
            this.synthKeyMap[key.toLowerCase()] = parseInt(noteIndex);
        }
        
        // Build drum map: key -> drumType
        this.drumKeyMap = {};
        const drumBindings = settings.drumKeyBindings || this.storage.getDefaultSettings().drumKeyBindings;
        for (const [drumType, key] of Object.entries(drumBindings)) {
            this.drumKeyMap[key.toLowerCase()] = drumType;
        }
    }
    
    init() {
        this.setupNavigation();
        this.setupKeyboards();
        this.setupDrumPads();
        this.setupSettings();
        this.setupKeyBindingEditor();
        this.setupWindowControls();
        this.setupKeyboardEvents();
        this.setupArrangementUI();
        this.setupModals();
        this.setupStopRecordingButtons();
        this.loadSettings();
        this.renderArrangementList();
    }
    
    setupNavigation() {
        const navBtns = document.querySelectorAll('.nav-btn');
        
        navBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const page = btn.dataset.page;
                this.switchPage(page);
                
                navBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });
    }
    
    switchPage(page) {
        this.currentPage = page;
        
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        document.getElementById(`page-${page}`).classList.add('active');
        
        // Stop notes when switching pages (unless recording)
        if (!this.arrangements.isRecording) {
            this.audio.stopAllNotes();
        }
        this.pressedKeys.clear();
        document.querySelectorAll('.key.active, .drum-pad.active').forEach(k => k.classList.remove('active'));
    }
    
    setupKeyboards() {
        this.createKeyboard('keyboard-lead', 4);
        this.createKeyboard('keyboard-bass', 2);
    }
    
    createKeyboard(containerId, baseOctave) {
        const container = document.getElementById(containerId);
        if (!container) return;
        
        container.innerHTML = '';
        
        const whiteKeyIndices = [0, 2, 4, 5, 7, 9, 11, 12];
        const blackKeyIndices = [1, 3, 6, 8, 10];
        const blackKeyPositions = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
        
        whiteKeyIndices.forEach((noteIndex) => {
            const key = document.createElement('div');
            key.className = 'key key-white';
            key.dataset.noteIndex = noteIndex;
            
            const keyLabel = document.createElement('span');
            keyLabel.className = 'key-label';
            keyLabel.textContent = this.keyNames[noteIndex];
            
            const noteLabel = document.createElement('span');
            noteLabel.className = 'key-note';
            noteLabel.textContent = this.noteNames[noteIndex];
            
            key.appendChild(keyLabel);
            key.appendChild(noteLabel);
            
            const type = containerId.includes('lead') ? 'lead' : 'bass';
            
            key.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.audio.init().then(() => {
                    this.playNote(noteIndex, type);
                    key.classList.add('active');
                });
            });
            
            key.addEventListener('mouseup', () => {
                this.stopNote(noteIndex, type);
                key.classList.remove('active');
            });
            
            key.addEventListener('mouseleave', () => {
                if (key.classList.contains('active')) {
                    this.stopNote(noteIndex, type);
                    key.classList.remove('active');
                }
            });
            
            container.appendChild(key);
        });
        
        blackKeyIndices.forEach(noteIndex => {
            const key = document.createElement('div');
            key.className = 'key key-black';
            key.dataset.noteIndex = noteIndex;
            
            const keyLabel = document.createElement('span');
            keyLabel.className = 'key-label';
            keyLabel.textContent = this.keyNames[noteIndex];
            
            key.appendChild(keyLabel);
            
            const whiteKeyWidth = 40;
            const whiteKeysBefore = blackKeyPositions[noteIndex];
            key.style.left = `${10 + (whiteKeysBefore + 1) * whiteKeyWidth - 12}px`;
            
            const type = containerId.includes('lead') ? 'lead' : 'bass';
            
            key.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.audio.init().then(() => {
                    this.playNote(noteIndex, type);
                    key.classList.add('active');
                });
            });
            
            key.addEventListener('mouseup', () => {
                this.stopNote(noteIndex, type);
                key.classList.remove('active');
            });
            
            key.addEventListener('mouseleave', () => {
                if (key.classList.contains('active')) {
                    this.stopNote(noteIndex, type);
                    key.classList.remove('active');
                }
            });
            
            container.appendChild(key);
        });
    }
    
    playNote(noteIndex, type) {
        const baseOctave = type === 'lead' ? 4 : 2;
        const octave = noteIndex === 12 ? baseOctave + 1 : baseOctave;
        const noteNameIndex = noteIndex === 12 ? 0 : noteIndex;
        const noteName = this.noteNames[noteNameIndex] + octave;
        
        this.audio.playSynthNote(noteName, type);
        
        // Record if recording
        if (this.arrangements.isRecording && this.arrangements.recordingInstrument === type) {
            this.arrangements.recordEvent('noteOn', { note: noteName, noteIndex });
        }
    }
    
    stopNote(noteIndex, type) {
        const baseOctave = type === 'lead' ? 4 : 2;
        const octave = noteIndex === 12 ? baseOctave + 1 : baseOctave;
        const noteNameIndex = noteIndex === 12 ? 0 : noteIndex;
        const noteName = this.noteNames[noteNameIndex] + octave;
        
        this.audio.stopSynthNote(noteName, type);
        
        // Record if recording
        if (this.arrangements.isRecording && this.arrangements.recordingInstrument === type) {
            this.arrangements.recordEvent('noteOff', { note: noteName, noteIndex });
        }
    }
    
    setupDrumPads() {
        const pads = document.querySelectorAll('.drum-pad');
        
        pads.forEach(pad => {
            pad.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.audio.init().then(() => {
                    const drumType = pad.dataset.drum;
                    this.playDrum(drumType);
                    pad.classList.add('active');
                    setTimeout(() => pad.classList.remove('active'), 100);
                });
            });
        });
    }
    
    playDrum(drumType) {
        this.audio.playDrum(drumType);
        
        // Record if recording drums
        if (this.arrangements.isRecording && this.arrangements.recordingInstrument === 'drums') {
            this.arrangements.recordEvent('noteOn', { drum: drumType });
        }
    }
    
    setupSettings() {
        const volumeSliders = [
            { id: 'master-volume', channel: 'master' },
            { id: 'lead-volume', channel: 'lead' },
            { id: 'bass-volume', channel: 'bass' },
            { id: 'drums-volume', channel: 'drums' },
            { id: 'metronome-volume', channel: 'metronome' }
        ];
        
        volumeSliders.forEach(({ id, channel }) => {
            const slider = document.getElementById(id);
            const valueDisplay = document.getElementById(`${id}-value`);
            
            if (slider && valueDisplay) {
                slider.addEventListener('input', () => {
                    const value = slider.value / 100;
                    this.audio.setVolume(channel, value);
                    valueDisplay.textContent = `${slider.value}%`;
                    this.saveSettings();
                });
            }
        });
    }
    
    loadSettings() {
        const data = this.storage.load();
        const settings = data.settings || this.storage.getDefaultSettings();
        
        // Load volume settings
        ['master', 'lead', 'bass', 'drums', 'metronome'].forEach(channel => {
            const key = `${channel}Volume`;
            const value = settings[key] ?? this.storage.getDefaultSettings()[key];
            const slider = document.getElementById(`${channel}-volume`);
            const valueDisplay = document.getElementById(`${channel}-volume-value`);
            
            if (slider) {
                slider.value = value;
                this.audio.setVolume(channel, value / 100);
            }
            if (valueDisplay) {
                valueDisplay.textContent = `${value}%`;
            }
        });
        
        // Load keybinding UI
        this.updateKeyBindingUI();
    }
    
    updateKeyBindingUI() {
        const data = this.storage.load();
        const settings = data.settings || this.storage.getDefaultSettings();
        
        // Update synth key inputs
        const synthBindings = settings.synthKeyBindings || this.storage.getDefaultSettings().synthKeyBindings;
        document.querySelectorAll('.key-input:not(.drum-key)').forEach(input => {
            const noteIndex = input.dataset.note;
            if (synthBindings[noteIndex]) {
                input.value = synthBindings[noteIndex].toUpperCase();
            }
        });
        
        // Update drum key inputs
        const drumBindings = settings.drumKeyBindings || this.storage.getDefaultSettings().drumKeyBindings;
        document.querySelectorAll('.key-input.drum-key').forEach(input => {
            const drumType = input.dataset.drum;
            if (drumBindings[drumType]) {
                input.value = drumBindings[drumType].toUpperCase();
            }
        });
    }
    
    saveSettings() {
        const data = this.storage.load();
        const currentSettings = data.settings || this.storage.getDefaultSettings();
        
        data.settings = {
            ...currentSettings,
            masterVolume: parseInt(document.getElementById('master-volume')?.value || 75),
            leadVolume: parseInt(document.getElementById('lead-volume')?.value || 75),
            bassVolume: parseInt(document.getElementById('bass-volume')?.value || 75),
            drumsVolume: parseInt(document.getElementById('drums-volume')?.value || 75),
            metronomeVolume: parseInt(document.getElementById('metronome-volume')?.value || 50)
        };
        this.storage.save(data);
    }
    
    setupKeyBindingEditor() {
        // Handle synth key binding changes
        document.querySelectorAll('.key-input').forEach(input => {
            input.addEventListener('click', () => {
                // Clear any other listening inputs
                document.querySelectorAll('.key-input.listening').forEach(i => i.classList.remove('listening'));
                input.classList.add('listening');
                this.listeningInput = input;
            });
        });
        
        // Listen for key press when binding
        document.addEventListener('keydown', (e) => {
            if (!this.listeningInput) return;
            
            e.preventDefault();
            e.stopPropagation();
            
            const key = e.key.toLowerCase();
            if (key.length !== 1) return; // Only single character keys
            
            const input = this.listeningInput;
            input.value = key.toUpperCase();
            input.classList.remove('listening');
            
            // Save the binding
            const data = this.storage.load();
            const settings = data.settings || this.storage.getDefaultSettings();
            
            if (input.classList.contains('drum-key')) {
                const drumType = input.dataset.drum;
                settings.drumKeyBindings = settings.drumKeyBindings || {};
                settings.drumKeyBindings[drumType] = key;
            } else {
                const noteIndex = input.dataset.note;
                settings.synthKeyBindings = settings.synthKeyBindings || {};
                settings.synthKeyBindings[noteIndex] = key;
            }
            
            data.settings = settings;
            this.storage.save(data);
            
            // Reload key bindings
            this.loadKeyBindings();
            this.listeningInput = null;
        });
        
        // Reset button
        document.getElementById('reset-keybinds')?.addEventListener('click', () => {
            const data = this.storage.load();
            const defaults = this.storage.getDefaultSettings();
            data.settings = {
                ...data.settings,
                synthKeyBindings: defaults.synthKeyBindings,
                drumKeyBindings: defaults.drumKeyBindings
            };
            this.storage.save(data);
            this.loadKeyBindings();
            this.updateKeyBindingUI();
        });
    }
    
    setupStopRecordingButtons() {
        document.querySelectorAll('.stop-recording-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (this.arrangements.isRecording) {
                    const recording = this.arrangements.stopRecording();
                    if (recording) {
                        // Switch back to arrangement page
                        this.switchPage('arrangement');
                        document.querySelectorAll('.nav-btn').forEach(navBtn => {
                            navBtn.classList.toggle('active', navBtn.dataset.page === 'arrangement');
                        });
                        this.renderRecordingsList();
                    }
                    // Hide all stop recording buttons
                    document.querySelectorAll('.stop-recording-floating').forEach(el => el.classList.add('hidden'));
                }
            });
        });
    }
    
    setupWindowControls() {
        document.getElementById('minimize-btn')?.addEventListener('click', () => {
            if (window.pywebview) {
                window.pywebview.api.minimize();
            }
        });
        
        document.getElementById('close-btn')?.addEventListener('click', () => {
            if (window.pywebview) {
                window.pywebview.api.close();
            }
        });
    }
    
    setupKeyboardEvents() {
        document.addEventListener('keydown', async (e) => {
            if (e.repeat) return;
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
            
            const key = e.key.toLowerCase();
            
            await this.audio.init();
            
            if (this.currentPage === 'lead' || this.currentPage === 'bass') {
                if (this.synthKeyMap.hasOwnProperty(key)) {
                    const noteIndex = this.synthKeyMap[key];
                    const type = this.currentPage;
                    
                    if (!this.pressedKeys.has(`${type}-${noteIndex}`)) {
                        this.pressedKeys.add(`${type}-${noteIndex}`);
                        this.playNote(noteIndex, type);
                        
                        const keyboardId = type === 'lead' ? 'keyboard-lead' : 'keyboard-bass';
                        const keyEl = document.querySelector(`#${keyboardId} .key[data-note-index="${noteIndex}"]`);
                        if (keyEl) keyEl.classList.add('active');
                    }
                }
            } else if (this.currentPage === 'drums') {
                if (this.drumKeyMap.hasOwnProperty(key)) {
                    const drumType = this.drumKeyMap[key];
                    this.playDrum(drumType);
                    
                    const pad = document.querySelector(`.drum-pad[data-drum="${drumType}"]`);
                    if (pad) {
                        pad.classList.add('active');
                        setTimeout(() => pad.classList.remove('active'), 100);
                    }
                }
            }
            
            // Space bar for play/stop in arrangement
            if (key === ' ' && this.currentPage === 'arrangement' && this.arrangements.currentArrangement) {
                e.preventDefault();
                if (this.arrangements.isPlaying) {
                    this.arrangements.stop();
                } else {
                    this.arrangements.play();
                }
            }
        });
        
        document.addEventListener('keyup', (e) => {
            const key = e.key.toLowerCase();
            
            if (this.currentPage === 'lead' || this.currentPage === 'bass') {
                if (this.synthKeyMap.hasOwnProperty(key)) {
                    const noteIndex = this.synthKeyMap[key];
                    const type = this.currentPage;
                    
                    this.pressedKeys.delete(`${type}-${noteIndex}`);
                    this.stopNote(noteIndex, type);
                    
                    const keyboardId = type === 'lead' ? 'keyboard-lead' : 'keyboard-bass';
                    const keyEl = document.querySelector(`#${keyboardId} .key[data-note-index="${noteIndex}"]`);
                    if (keyEl) keyEl.classList.remove('active');
                }
            }
        });
    }
    
    setupArrangementUI() {
        // New arrangement button - auto-create without modal
        document.getElementById('new-arrangement-btn')?.addEventListener('click', () => {
            const songNumber = this.arrangements.arrangements.length + 1;
            const arrangement = this.arrangements.createArrangement(`song${songNumber}`, 120, 4);
            this.renderArrangementList();
            this.selectArrangement(arrangement.id);
        });
        
        // Play button
        document.getElementById('play-btn')?.addEventListener('click', () => {
            if (this.arrangements.isPlaying) {
                this.arrangements.stop();
            } else {
                this.arrangements.play();
            }
        });
        
        // Stop button
        document.getElementById('stop-btn')?.addEventListener('click', () => {
            this.arrangements.stop();
        });
        
        // Metronome button
        document.getElementById('metronome-btn')?.addEventListener('click', () => {
            const enabled = this.arrangements.toggleMetronome();
            document.getElementById('metronome-btn').classList.toggle('active', enabled);
        });
        
        // Record button
        document.getElementById('record-btn')?.addEventListener('click', () => {
            if (this.arrangements.isRecording) {
                const recording = this.arrangements.stopRecording();
                if (recording) {
                    this.renderRecordingsList();
                }
            } else {
                document.getElementById('recording-settings').classList.remove('hidden');
            }
        });
        
        // Start recording button
        document.getElementById('start-recording-btn')?.addEventListener('click', () => {
            const instrument = document.getElementById('record-instrument').value;
            const quantize = document.getElementById('record-quantize').value;
            
            document.getElementById('recording-settings').classList.add('hidden');
            
            // Switch to the instrument page
            this.switchPage(instrument);
            document.querySelectorAll('.nav-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.page === instrument);
            });
            
            this.arrangements.startRecording(instrument, quantize);
        });
        
        // Cancel recording button
        document.getElementById('cancel-recording-btn')?.addEventListener('click', () => {
            document.getElementById('recording-settings').classList.add('hidden');
        });
        
        // Arrangement name change
        document.getElementById('arrangement-name')?.addEventListener('change', (e) => {
            this.arrangements.updateArrangement({ name: e.target.value });
            this.renderArrangementList();
        });
        
        // BPM change
        document.getElementById('arrangement-bpm')?.addEventListener('change', (e) => {
            const bpm = Math.min(300, Math.max(40, parseInt(e.target.value) || 120));
            e.target.value = bpm;
            this.arrangements.updateArrangement({ bpm });
            this.renderArrangementList();
        });
        
        // Time signature change
        document.getElementById('arrangement-time-sig')?.addEventListener('change', (e) => {
            this.arrangements.updateArrangement({ timeSignature: parseInt(e.target.value) });
            this.renderArrangementList();
        });
    }
    
    setupModals() {
        // New arrangement modal
        document.getElementById('cancel-new-arrangement')?.addEventListener('click', () => {
            document.getElementById('new-arrangement-modal').classList.add('hidden');
        });
        
        document.getElementById('create-arrangement')?.addEventListener('click', () => {
            const name = document.getElementById('new-arrangement-name').value;
            const bpm = parseInt(document.getElementById('new-arrangement-bpm').value) || 120;
            const timeSig = parseInt(document.getElementById('new-arrangement-time-sig').value) || 4;
            
            const arrangement = this.arrangements.createArrangement(name, bpm, timeSig);
            this.renderArrangementList();
            this.selectArrangement(arrangement.id);
            
            document.getElementById('new-arrangement-modal').classList.add('hidden');
            document.getElementById('new-arrangement-name').value = '';
            document.getElementById('new-arrangement-bpm').value = 120;
        });
        
        // Delete modal
        document.getElementById('cancel-delete')?.addEventListener('click', () => {
            document.getElementById('delete-modal').classList.add('hidden');
            this.arrangements.deleteTargetId = null;
            this.arrangements.deleteTargetType = null;
        });
        
        document.getElementById('confirm-delete')?.addEventListener('click', () => {
            if (this.arrangements.deleteTargetId) {
                if (this.arrangements.deleteTargetType === 'arrangement') {
                    this.arrangements.deleteArrangement(this.arrangements.deleteTargetId);
                    // Hide editor if we deleted the current arrangement
                    document.getElementById('arrangement-editor').classList.add('hidden');
                    document.getElementById('no-arrangement-view').classList.remove('hidden');
                    this.renderArrangementList();
                } else {
                    this.arrangements.deleteRecording(this.arrangements.deleteTargetId);
                    this.renderRecordingsList();
                }
            }
            document.getElementById('delete-modal').classList.add('hidden');
            this.arrangements.deleteTargetId = null;
            this.arrangements.deleteTargetType = null;
        });
    }
    
    renderArrangementList() {
        const list = document.getElementById('arrangement-list');
        if (!list) return;
        
        list.innerHTML = '';
        
        this.arrangements.arrangements.forEach(arr => {
            const item = document.createElement('div');
            item.className = 'arrangement-item';
            if (this.arrangements.currentArrangement?.id === arr.id) {
                item.classList.add('active');
            }
            
            item.innerHTML = `
                <div class="arrangement-item-content">
                    <div class="arrangement-item-name">${arr.name}</div>
                    <div class="arrangement-item-meta">${arr.bpm} BPM • ${arr.timeSignature}/4</div>
                </div>
                <button class="arrangement-delete-btn" data-id="${arr.id}" title="Delete">
                    <img src="assets/images/trash.svg" alt="Delete">
                </button>
            `;
            
            item.querySelector('.arrangement-item-content').addEventListener('click', () => {
                this.selectArrangement(arr.id);
            });
            
            item.querySelector('.arrangement-delete-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                this.arrangements.deleteTargetId = arr.id;
                this.arrangements.deleteTargetType = 'arrangement';
                document.getElementById('delete-modal-title').textContent = 'Delete Arrangement';
                document.getElementById('delete-modal-text').textContent = 'Are you sure you want to delete this arrangement and all its recordings?';
                document.getElementById('delete-modal').classList.remove('hidden');
            });
            
            list.appendChild(item);
        });
    }
    
    selectArrangement(id) {
        const arr = this.arrangements.selectArrangement(id);
        if (!arr) return;
        
        // Update UI
        document.getElementById('no-arrangement-view').classList.add('hidden');
        document.getElementById('arrangement-editor').classList.remove('hidden');
        
        document.getElementById('arrangement-name').value = arr.name;
        document.getElementById('arrangement-bpm').value = arr.bpm;
        document.getElementById('arrangement-time-sig').value = arr.timeSignature;
        
        this.renderArrangementList();
        this.renderRecordingsList();
    }
    
    renderRecordingsList() {
        const list = document.getElementById('recordings-list');
        const noRecordings = document.getElementById('no-recordings');
        const arr = this.arrangements.currentArrangement;
        
        if (!list || !arr) return;
        
        list.innerHTML = '';
        
        if (arr.recordings.length === 0) {
            noRecordings.classList.remove('hidden');
            list.classList.add('hidden');
            return;
        }
        
        noRecordings.classList.add('hidden');
        list.classList.remove('hidden');
        
        arr.recordings.forEach((rec, index) => {
            const item = document.createElement('div');
            item.className = 'recording-item';
            
            const iconMap = {
                lead: 'lead.svg',
                bass: 'bass.svg',
                drums: 'drums.svg'
            };
            
            const duration = rec.duration.toFixed(1);
            const eventCount = rec.events.filter(e => e.type === 'noteOn').length;
            
            item.innerHTML = `
                <div class="recording-instrument">
                    <img src="assets/images/${iconMap[rec.instrument]}" alt="${rec.instrument}">
                </div>
                <div class="recording-info">
                    <div class="recording-name">${rec.instrument.charAt(0).toUpperCase() + rec.instrument.slice(1)} #${index + 1}</div>
                    <div class="recording-meta">${duration}s • ${eventCount} notes${rec.quantized ? ' • Quantized' : ''}</div>
                </div>
                <div class="recording-controls">
                    <button class="recording-btn mute-btn ${rec.muted ? 'muted' : ''}" data-id="${rec.id}" title="Mute">
                        <img src="assets/images/mute.svg" alt="Mute">
                    </button>
                    <button class="recording-btn solo-btn ${rec.solo ? 'active' : ''}" data-id="${rec.id}" title="Solo">
                        <img src="assets/images/solo.svg" alt="Solo">
                    </button>
                    <button class="recording-btn delete-btn" data-id="${rec.id}" title="Delete">
                        <img src="assets/images/delete.svg" alt="Delete">
                    </button>
                </div>
            `;
            
            // Event listeners
            item.querySelector('.mute-btn').addEventListener('click', (e) => {
                const muted = this.arrangements.toggleMute(rec.id);
                e.currentTarget.classList.toggle('muted', muted);
            });
            
            item.querySelector('.solo-btn').addEventListener('click', (e) => {
                const solo = this.arrangements.toggleSolo(rec.id);
                e.currentTarget.classList.toggle('active', solo);
            });
            
            item.querySelector('.delete-btn').addEventListener('click', () => {
                this.arrangements.deleteTargetId = rec.id;
                this.arrangements.deleteTargetType = 'recording';
                document.getElementById('delete-modal-title').textContent = 'Delete Recording';
                document.getElementById('delete-modal-text').textContent = 'Are you sure you want to delete this recording?';
                document.getElementById('delete-modal').classList.remove('hidden');
            });
            
            list.appendChild(item);
        });
    }
}


// ============================================
// Splash Screen Controller
// ============================================

// Global function called from Python to play launch sound
window.playLaunchSound = async function() {
    try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // Resume context if suspended
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }
        
        const response = await fetch('assets/sounds/launch_sound.wav');
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        
        const source = audioContext.createBufferSource();
        const gainNode = audioContext.createGain();
        gainNode.gain.value = 0.5;
        
        source.buffer = audioBuffer;
        source.connect(gainNode);
        gainNode.connect(audioContext.destination);
        source.start(0);
        console.log('Launch sound played successfully');
    } catch (e) {
        console.log('Launch sound failed:', e);
    }
};

class SplashController {
    constructor(onComplete) {
        this.onComplete = onComplete;
        this.duration = 2000; // 2 seconds
    }
    
    async start() {
        const splash = document.getElementById('splash-screen');
        const appContainer = document.getElementById('app-container');
        
        // After animation completes
        setTimeout(() => {
            splash.style.display = 'none';
            appContainer.classList.remove('hidden');
            this.onComplete();
        }, this.duration);
    }
}


// ============================================
// Initialize Application
// ============================================

document.addEventListener('DOMContentLoaded', () => {
    const storage = new StorageManager();
    const audioEngine = new AudioEngine();
    const arrangementManager = new ArrangementManager(audioEngine, storage);
    const ui = new UIController(audioEngine, arrangementManager, storage);
    const visualizer = new Visualizer(audioEngine);
    
    const splash = new SplashController(async () => {
        ui.init();
        await visualizer.init();
        console.log('gurgenMusicLab initialized');
    });
    
    splash.start();
});
