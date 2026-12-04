import { useCallback, useEffect, useRef, useState } from 'react';
import { GameOver } from './components/GameOver';
import { Hud } from './components/Hud';
import { PauseMenu } from './components/PauseMenu';
import { TitleScreen } from './components/TitleScreen';
import { UpgradePicker } from './components/UpgradePicker';
import { AudioEngine } from './game/audio';
import { Game } from './game/game';
import { loadSave, writeSave } from './game/storage';
import { EMPTY_HUD } from './game/types';
import type { HudState, Phase, RunStats } from './game/types';
import type { UpgradeDef, UpgradeLevels } from './game/upgrades';

const PICK_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'];

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);

  const [phase, setPhase] = useState<Phase>('title');
  const [hud, setHud] = useState<HudState>(EMPTY_HUD);
  const [choices, setChoices] = useState<UpgradeDef[]>([]);
  const [levels, setLevels] = useState<UpgradeLevels>({});
  const [run, setRun] = useState<{ stats: RunStats; newBest: boolean } | null>(null);
  const [best, setBest] = useState(() => {
    const s = loadSave();
    return { score: s.bestScore, wave: s.bestWave };
  });
  const [muted, setMuted] = useState(() => loadSave().muted);
  const [music, setMusic] = useState(() => loadSave().music);
  const [touch, setTouch] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches,
  );

  // Refs so the game callbacks (set up once) always see the latest state.
  const phaseRef = useRef(phase);
  const choicesRef = useRef(choices);
  const overAtRef = useRef(0);
  phaseRef.current = phase;
  choicesRef.current = choices;

  const start = useCallback(() => {
    const audio = audioRef.current;
    const game = gameRef.current;
    if (!audio || !game) return;
    audio.init(); // Needs a user gesture, which this click / key press provides.
    audio.startMusic();
    game.startRun();
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      const s = loadSave();
      s.muted = next;
      writeSave(s);
      return next;
    });
  }, []);

  const toggleMusic = useCallback(() => {
    setMusic((prev) => {
      const next = !prev;
      audioRef.current?.setMusic(next);
      const s = loadSave();
      s.music = next;
      writeSave(s);
      return next;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const save = loadSave();
    const audio = new AudioEngine();
    audio.muted = save.muted;
    audio.musicOn = save.music;
    const game = new Game(canvas, audio);
    gameRef.current = game;
    audioRef.current = audio;

    game.onHud = setHud;
    game.onPhase = setPhase;
    game.onChoices = (c, lv) => {
      setChoices(c);
      setLevels(lv);
    };
    game.onGameOver = (stats, newBest) => {
      overAtRef.current = performance.now();
      setRun({ stats, newBest });
      const s = loadSave();
      setBest({ score: s.bestScore, wave: s.bestWave });
    };

    // `?debug` in the URL exposes the game instance for automated screenshots and tests.
    if (new URLSearchParams(window.location.search).has('debug')) {
      (window as unknown as { __blinkblade?: Game }).__blinkblade = game;
    }

    const detach = game.input.attach(canvas);
    game.input.onPause = () => game.togglePause();
    game.input.onTouchMode = () => setTouch(true);
    game.input.onKey = (code) => {
      if (code === 'KeyM') {
        toggleMute();
      } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        const p = phaseRef.current;
        if (p === 'title') start();
        // A short guard so a key mashed during the death animation does not skip the results.
        else if (p === 'gameover' && code !== 'Space' && performance.now() - overAtRef.current > 600) start();
      } else if (phaseRef.current === 'upgrade') {
        const i = PICK_KEYS.indexOf(code);
        const pick = i >= 0 ? choicesRef.current[i] : undefined;
        if (pick) game.chooseUpgrade(pick);
      }
    };

    const onResize = () => game.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
    onResize();
    window.addEventListener('resize', onResize);
    game.startLoop();

    return () => {
      window.removeEventListener('resize', onResize);
      detach();
      game.destroy();
      audio.stopMusic();
    };
  }, [start, toggleMute]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#04050b]">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full touch-none"
        style={{ cursor: phase === 'playing' ? 'none' : 'default' }}
      />
      {phase === 'playing' && (
        <Hud hud={hud} muted={muted} onPause={() => gameRef.current?.togglePause()} onMute={toggleMute} />
      )}
      {phase === 'title' && <TitleScreen best={best} touch={touch} onStart={start} />}
      {phase === 'upgrade' && (
        <UpgradePicker
          choices={choices}
          levels={levels}
          wave={hud.wave}
          onPick={(u) => gameRef.current?.chooseUpgrade(u)}
        />
      )}
      {phase === 'paused' && (
        <PauseMenu
          muted={muted}
          music={music}
          onResume={() => gameRef.current?.togglePause()}
          onRestart={start}
          onQuit={() => gameRef.current?.quitToTitle()}
          onMute={toggleMute}
          onMusic={toggleMusic}
        />
      )}
      {phase === 'gameover' && run && (
        <GameOver
          stats={run.stats}
          newBest={run.newBest}
          best={best.score}
          onRetry={start}
          onTitle={() => gameRef.current?.quitToTitle()}
        />
      )}
    </div>
  );
}

export default App;
