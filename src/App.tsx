import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LoadoutPanel,
  MissionsPanel,
  PauseModal,
  ResultModal,
  ShopPanel,
  StatsPanel,
} from './components/MenuPanels';
import { PlayingHud } from './components/PlayingHud';
import { TitleScreen } from './components/TitleScreen';
import { audio } from './game/audio';
import { MISSIONS, WEAPON_LIST } from './game/catalog';
import { DemolitionEngine } from './game/engine';
import { evaluateMissionResult } from './game/physics';
import {
  applyEvaluationToSave,
  claimDailyMission,
  createInitialSave,
  loadSaveData,
  persistSaveData,
  purchaseUpgrade,
  unlockWeapon,
  updateSettings,
} from './game/storage';
import type {
  BuildingId,
  EvaluationResult,
  GameMode,
  GameScreen,
  HudSnapshot,
  MissionDef,
  SaveData,
  UpgradeStat,
  WeaponId,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  destructionPct: 0,
  targetPct: 55,
  remainingBlocks: 100,
  totalBlocks: 100,
  budgetRemaining: 2400,
  budgetTotal: 2400,
  spent: 0,
  elapsedSec: 0,
  timeRemaining: null,
  shotsFired: 0,
  barrelsTriggered: 0,
  activeCharges: 0,
  activeWeapon: 'sticky_bomb',
  cooldownRatio: 0,
  slowMo: false,
  slowMoEnergy: 1,
  cameraMode: 'orbit',
  comboCount: 0,
  wave: 1,
  mode: 'campaign',
  missionId: MISSIONS[0].id,
  missionTitle: MISSIONS[0].title,
  gravityScale: 1,
  targetHitLabel: '',
  objectiveMet: false,
  bonusMet: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DemolitionEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadSaveData());
  const [screen, setScreen] = useState<GameScreen>('title');
  const [returnScreen, setReturnScreen] = useState<GameScreen>('title');
  const [mode, setMode] = useState<GameMode>('campaign');
  const [mission, setMission] = useState<MissionDef>(MISSIONS[0]);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('sticky_bomb');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [wave, setWave] = useState(1);

  const saveRef = useRef(save);
  const screenRef = useRef(screen);
  const modeRef = useRef(mode);
  const missionRef = useRef(mission);
  const waveRef = useRef(wave);
  const selectedWeaponRef = useRef(selectedWeapon);

  saveRef.current = save;
  screenRef.current = screen;
  modeRef.current = mode;
  missionRef.current = mission;
  waveRef.current = wave;
  selectedWeaponRef.current = selectedWeapon;

  // Persist save changes to LocalStorage
  useEffect(() => {
    persistSaveData(save);
    audio.setMuted(save.settings.muted);
    audio.setMusicEnabled(save.settings.musicEnabled);
  }, [save]);

  // Mirror game state to body[data-state]
  useEffect(() => {
    if (screen === 'playing') document.body.dataset.state = 'playing';
    else if (screen === 'paused') document.body.dataset.state = 'paused';
    else if (screen === 'victory' || screen === 'gameover') document.body.dataset.state = 'gameover';
    else document.body.dataset.state = 'title';
  }, [screen]);

  const startMission = useCallback(
    (
      targetMission: MissionDef,
      targetMode: GameMode,
      startWeapon?: WeaponId,
      startWave = 1,
      fromGesture = true
    ) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (fromGesture) {
        audio.unlock();
        audio.playClick();
      }
      const chosen = startWeapon ?? selectedWeaponRef.current;
      const validWeapon =
        targetMode === 'sandbox' || saveRef.current.unlockedWeapons.includes(chosen)
          ? chosen
          : 'sticky_bomb';
      setMission(targetMission);
      setMode(targetMode);
      setWave(startWave);
      setSelectedWeapon(validWeapon);
      setResult(null);
      setScreen('playing');
      (document.activeElement as HTMLElement | null)?.blur?.();
      eng.startSession({
        mission: targetMission,
        mode: targetMode,
        weaponUpgrades: saveRef.current.weaponUpgrades,
        activeWeapon: validWeapon,
        autoSlowMo: saveRef.current.settings.autoSlowMo,
        gravityScale: 1.0,
        wave: startWave,
      });
    },
    []
  );

  // Mount Three.js engine once inside isolated sibling container
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new DemolitionEngine(el, {
      onHudUpdate: (snap) => {
        setHud(snap);
      },
      onMissionComplete: (payload) => {
        const curMission = missionRef.current;
        const curMode = modeRef.current;
        const evalRes = evaluateMissionResult({
          mission: curMission,
          mode: curMode,
          victory: payload.victory,
          destructionPct: payload.destructionPct,
          elapsedSec: payload.elapsedSec,
          spent: payload.spent,
          shotsFired: payload.shotsFired,
          barrelsTriggered: payload.barrelsTriggered,
          failReason: payload.failReason,
        });
        setResult(evalRes);
        if (payload.victory) audio.playVictory();
        else audio.playDefeat();

        setSave((prev) =>
          applyEvaluationToSave(
            prev,
            curMission.id,
            evalRes,
            payload.destroyedBlocks,
            payload.maxCombo,
            curMode === 'survival' && payload.victory ? waveRef.current : 0
          )
        );
        setScreen(payload.victory ? 'victory' : 'gameover');
      },
    });
    engineRef.current = engine;

    // Support ?autostart=1 to jump directly into playable Mission 1
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      startMission(MISSIONS[0], 'campaign', 'sticky_bomb', 1, false);
    } else {
      engine.setTitleMode(true);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [startMission]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const cur = screenRef.current;

      if (cur === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startMission(missionRef.current, 'campaign');
        return;
      }

      if (e.code === 'KeyM') {
        setSave((prev) => updateSettings(prev, { muted: !prev.settings.muted }));
        return;
      }

      if (cur === 'playing') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          engineRef.current?.setPaused(true);
          setScreen('paused');
          return;
        }
        if (e.code === 'KeyR') {
          startMission(missionRef.current, modeRef.current, selectedWeaponRef.current, waveRef.current);
          return;
        }
        if (e.code === 'KeyC') {
          engineRef.current?.cycleCameraMode();
          return;
        }
        if (e.code === 'KeyF') {
          engineRef.current?.detonateAllRemoteCharges();
          return;
        }
        if (e.code === 'KeyQ' || e.code === 'KeyE') {
          engineRef.current?.setManualSlowMo(true);
          return;
        }
        // Weapon hotkeys 1-0
        const digitMatch = WEAPON_LIST.find((w) => e.key === w.keyHint);
        if (digitMatch) {
          const allowed =
            modeRef.current === 'sandbox' || saveRef.current.unlockedWeapons.includes(digitMatch.id);
          if (allowed) {
            setSelectedWeapon(digitMatch.id);
            engineRef.current?.setActiveWeapon(digitMatch.id);
            audio.playClick();
          }
        }
      } else if (cur === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.preventDefault();
        engineRef.current?.setPaused(false);
        setScreen('playing');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyQ' || e.code === 'KeyE') {
        engineRef.current?.setManualSlowMo(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [startMission]);

  const availableWeapons: WeaponId[] =
    mode === 'sandbox' ? WEAPON_LIST.map((w) => w.id) : save.unlockedWeapons;

  const openPanel = (target: GameScreen) => {
    audio.unlock();
    audio.playClick();
    setReturnScreen(screen);
    setScreen(target);
  };

  const goTitle = () => {
    audio.playClick();
    setScreen('title');
    engineRef.current?.setTitleMode(true);
  };

  const completedCount = Object.values(save.missionProgress).filter((p) => p.completed).length;
  const missionIdx = MISSIONS.findIndex((m) => m.id === mission.id);
  const nextMission = missionIdx >= 0 && missionIdx < MISSIONS.length - 1 ? MISSIONS[missionIdx + 1] : null;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#181a1f]">
      {/* Isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        data-testid="game-canvas-wrap"
        className="absolute inset-0 w-full h-full"
      />

      {screen === 'title' && (
        <TitleScreen
          coins={save.coins}
          level={save.level}
          completedCount={completedCount}
          totalMissions={MISSIONS.length}
          onQuickPlay={() => startMission(mission, 'campaign')}
          onOpenMissions={() => openPanel('missions')}
          onOpenShop={() => openPanel('shop')}
          onOpenStats={() => openPanel('stats')}
        />
      )}

      {screen === 'playing' && (
        <PlayingHud
          hud={hud}
          availableWeapons={availableWeapons}
          weaponUpgrades={save.weaponUpgrades}
          muted={save.settings.muted}
          onSelectWeapon={(id) => {
            setSelectedWeapon(id);
            engineRef.current?.setActiveWeapon(id);
            audio.playClick();
          }}
          onDetonate={() => engineRef.current?.detonateAllRemoteCharges()}
          onCycleCamera={() => {
            engineRef.current?.cycleCameraMode();
            audio.playClick();
          }}
          onToggleSlowMo={() => {
            engineRef.current?.setManualSlowMo(!hud.slowMo);
          }}
          onToggleMute={() => {
            setSave((prev) => updateSettings(prev, { muted: !prev.settings.muted }));
          }}
          onPause={() => {
            engineRef.current?.setPaused(true);
            setScreen('paused');
          }}
          onRestart={() => startMission(mission, mode, selectedWeapon, wave)}
          onFinishEarly={() => engineRef.current?.finishMissionNow()}
          onSandboxBuilding={(buildingId: BuildingId) => {
            const match = MISSIONS.find((m) => m.buildingId === buildingId) ?? MISSIONS[0];
            startMission(match, 'sandbox', selectedWeapon, 1);
          }}
          onSandboxGravity={(g) => engineRef.current?.setGravityScale(g)}
          onSandboxBarrels={() => engineRef.current?.spawnSandboxBarrels()}
        />
      )}

      {screen === 'missions' && (
        <MissionsPanel
          save={save}
          selectedMode={mode}
          onSelectMode={setMode}
          onSelectMission={(m) => {
            setMission(m);
            setScreen('loadout');
            audio.playClick();
          }}
          onBack={goTitle}
          onOpenShop={() => openPanel('shop')}
        />
      )}

      {screen === 'loadout' && (
        <LoadoutPanel
          save={save}
          mission={mission}
          mode={mode}
          selectedWeapon={selectedWeapon}
          onSelectWeapon={setSelectedWeapon}
          onLaunch={() => startMission(mission, mode, selectedWeapon, 1)}
          onBack={() => setScreen('missions')}
          onOpenShop={() => openPanel('shop')}
        />
      )}

      {screen === 'shop' && (
        <ShopPanel
          save={save}
          onUnlock={(id) => {
            setSave((prev) => {
              const res = unlockWeapon(prev, id);
              if (res.ok) audio.playVictory();
              return res.save;
            });
          }}
          onUpgrade={(id, stat: UpgradeStat) => {
            setSave((prev) => {
              const res = purchaseUpgrade(prev, id, stat);
              if (res.ok) audio.playClick();
              return res.save;
            });
          }}
          onBack={() => {
            audio.playClick();
            setScreen(returnScreen === 'playing' || returnScreen === 'paused' ? 'missions' : returnScreen);
          }}
        />
      )}

      {screen === 'stats' && (
        <StatsPanel
          save={save}
          onClaimDaily={(id) => {
            setSave((prev) => {
              const next = claimDailyMission(prev, id);
              if (next.coins > prev.coins) audio.playVictory();
              return next;
            });
          }}
          onToggleSetting={(key) => {
            setSave((prev) => updateSettings(prev, { [key]: !prev.settings[key] }));
          }}
          onResetSave={() => {
            const fresh = createInitialSave();
            setSave(fresh);
            audio.playClick();
          }}
          onBack={goTitle}
        />
      )}

      {screen === 'paused' && (
        <PauseModal
          onResume={() => {
            engineRef.current?.setPaused(false);
            setScreen('playing');
          }}
          onRestart={() => startMission(mission, mode, selectedWeapon, wave)}
          onMissions={() => {
            engineRef.current?.setTitleMode(true);
            setScreen('missions');
          }}
          onTitle={goTitle}
        />
      )}

      {(screen === 'victory' || screen === 'gameover') && result && (
        <ResultModal
          mission={mission}
          result={result}
          hasNextMission={Boolean(nextMission)}
          onNext={() => {
            if (nextMission) {
              startMission(
                nextMission,
                mode,
                selectedWeapon,
                mode === 'survival' ? wave + 1 : 1
              );
            }
          }}
          onReplay={() => startMission(mission, mode, selectedWeapon, wave)}
          onShop={() => openPanel('shop')}
          onMissions={() => {
            engineRef.current?.setTitleMode(true);
            setScreen('missions');
          }}
        />
      )}
    </div>
  );
}
