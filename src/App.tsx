import { RotateCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FightHud } from './components/FightHud';
import { LanLobbyModal } from './components/LanLobbyModal';
import { MatchOverModal, PauseModal } from './components/PauseAndEndModals';
import { OfflineIndicator } from './components/PWAInstallButton';
import { TitleOverlay } from './components/TitleOverlay';
import { TouchControls } from './components/TouchControls';
import {
  hasNativeAndroidLan,
  scanNearbyPhoneHosts,
  startPhoneLanHost,
  stopPhoneLanHost,
  type DiscoveredLanHost,
  type HostedLanInfo,
} from './game/androidLan';
import { soundEngine } from './game/audio';
import { FightingEngine } from './game/engine';
import { DuelNetClient, loadSavedServerAddress, type NetRoomState } from './game/net';
import { loadCareerStats, recordMatchResult } from './game/storage';
import type {
  AppScreen,
  CareerStats,
  Difficulty,
  FighterId,
  GameMode,
  HudSnapshot,
  InputActionState,
  MatchSummary,
  StageId,
} from './game/types';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FightingEngine | null>(null);
  const netRef = useRef<DuelNetClient | null>(null);

  const [screen, setScreen] = useState<AppScreen>('TITLE');
  const [mode, setMode] = useState<GameMode>('arcade');
  const [difficulty, setDifficulty] = useState<Difficulty>('hard');
  const [p1Id, setP1Id] = useState<FighterId>('ren');
  const [p2Id, setP2Id] = useState<FighterId>('kaede');
  const [stageId, setStageId] = useState<StageId>('temple');
  const [muted, setMuted] = useState(false);
  const [touchEnabled, setTouchEnabled] = useState<boolean>(() => detectTouchDevice());
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissPortraitHint, setDismissPortraitHint] = useState(false);

  // Real-time 1v1 Wi-Fi / Room Duel state
  const [showLanLobby, setShowLanLobby] = useState(false);
  const [netConnected, setNetConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [netRoom, setNetRoom] = useState<NetRoomState | null>(null);
  const [netSlot, setNetSlot] = useState<0 | 1 | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const [serverAddress, setServerAddress] = useState<string>(() => loadSavedServerAddress());
  const [nativeLanAvailable] = useState<boolean>(() => hasNativeAndroidLan());
  const [hostedLanInfo, setHostedLanInfo] = useState<HostedLanInfo | null>(null);
  const [discoveredHosts, setDiscoveredHosts] = useState<DiscoveredLanHost[]>([]);
  const [scanningHosts, setScanningHosts] = useState(false);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [matchSummary, setMatchSummary] = useState<MatchSummary | null>(null);
  const [careerStats, setCareerStats] = useState<CareerStats>(() => loadCareerStats());

  const screenRef = useRef<AppScreen>(screen);
  screenRef.current = screen;
  const netSlotRef = useRef<0 | 1 | null>(netSlot);
  netSlotRef.current = netSlot;
  const modeRef = useRef<GameMode>(mode);
  modeRef.current = mode;

  // Detect narrow mobile portrait orientation to recommend Android landscape play
  useEffect(() => {
    const checkOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 680;
      setIsPortraitMobile(portrait);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  // Mount the isolated 60fps canvas engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new FightingEngine(canvas, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onMatchOver: (summary) => {
        setMatchSummary(summary);
        if (summary.mode === 'lan' && netSlotRef.current === 0) {
          netRef.current?.sendMatchOver(summary);
        }
        setCareerStats(
          recordMatchResult({
            p1Won: summary.winnerSlot === 0,
            p1MaxCombo: summary.p1MaxCombo,
            p1Parries: summary.p1Parries,
            durationSec: summary.durationSec,
            isArcade: summary.mode === 'arcade',
          })
        );
        setScreen('MATCH_OVER');
      },
    });

    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Initialize WebSocket 1v1 Duel client & check ?room=XXXX invite link
  useEffect(() => {
    const client = new DuelNetClient({
      onStatusChange: (connected) => setNetConnected(connected),
      onPing: (ms) => setPingMs(ms),
      onRoomJoined: (_code, slot, room) => {
        setNetError(null);
        setNetSlot(slot);
        setNetRoom(room);
        setP1Id(room.players[0].fighterId);
        setP2Id(room.players[1].fighterId);
        setStageId(room.stageId);
      },
      onRoomState: (room) => {
        setNetRoom(room);
        setP1Id(room.players[0].fighterId);
        setP2Id(room.players[1].fighterId);
        setStageId(room.stageId);
      },
      onMatchStart: ({ p1Id: matchP1, p2Id: matchP2, stageId: matchStage }) => {
        const mySlot = netSlotRef.current;
        if (mySlot === null) return;
        setNetError(null);
        setShowLanLobby(false);
        setMatchSummary(null);
        setMode('lan');
        setP1Id(matchP1);
        setP2Id(matchP2);
        setStageId(matchStage);
        setScreen('PLAYING');

        engineRef.current?.startNetworkMatch({
          role: mySlot === 0 ? 'host' : 'guest',
          p1Id: matchP1,
          p2Id: matchP2,
          stageId: matchStage,
          onHostState: (state) => client.sendStateSync(state),
          onHostFx: (event) => client.sendFxEvent(event),
          onGuestInput: (held, pressed) => client.sendGuestInput(held, pressed),
        });
      },
      onRemoteInput: (held, pressed) => {
        engineRef.current?.applyRemoteInput(held, pressed);
      },
      onStateSync: (state) => {
        engineRef.current?.applyNetworkState(state);
      },
      onFxEvent: (event) => {
        engineRef.current?.applyNetworkFx(event);
      },
      onMatchOver: (summary) => {
        setMatchSummary(summary);
        setScreen('MATCH_OVER');
      },
      onOpponentLeft: (reason) => {
        setNetError(reason);
        setMatchSummary(null);
        setScreen('TITLE');
        setShowLanLobby(true);
        engineRef.current?.initAttractMode();
      },
      onBackToLobby: () => {
        setMatchSummary(null);
        setScreen('TITLE');
        setShowLanLobby(true);
        engineRef.current?.initAttractMode();
      },
      onError: (message) => {
        setNetError(message);
      },
    });

    netRef.current = client;

    // Auto-join if opened via shared ?room=XXXX invite link
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode && /^[A-Za-z0-9]{4,6}$/.test(inviteCode.trim())) {
      setMode('lan');
      setShowLanLobby(true);
      client.connect();
      client.joinRoom(inviteCode.trim().toUpperCase(), 'kaede');
      // Strip room param from address bar cleanly without reload
      window.history.replaceState({}, '', window.location.pathname);
    }

    return () => {
      client.disconnect();
      netRef.current = null;
    };
  }, []);

  // Sync fighter/stage selection preview into live attract background
  useEffect(() => {
    if (screen === 'TITLE') {
      engineRef.current?.previewSelection(p1Id, p2Id, stageId);
    }
  }, [p1Id, p2Id, stageId, screen]);

  const handleRequestFullscreen = useCallback(async () => {
    soundEngine.unlock();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        const orientation = window.screen.orientation as unknown as {
          lock?: (mode: string) => Promise<void>;
        };
        if (orientation?.lock) {
          await orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore fullscreen restrictions inside embedded iframes
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    soundEngine.unlock();
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) {
      soundEngine.playUiClick();
    }
  }, []);

  const handleToggleTouch = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    setTouchEnabled((prev) => !prev);
  }, []);

  const handleOpenLanLobby = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    setNetError(null);
    setShowLanLobby(true);
    if (!nativeLanAvailable) {
      netRef.current?.connect();
    }
  }, [nativeLanAvailable]);

  const handleScanHosts = useCallback(async () => {
    if (!nativeLanAvailable) return;
    setScanningHosts(true);
    const hosts = await scanNearbyPhoneHosts();
    setDiscoveredHosts(hosts);
    setScanningHosts(false);
  }, [nativeLanAvailable]);

  const handleHostOnPhone = useCallback(async (fId: FighterId, stId: StageId) => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    setNetError(null);
    try {
      const info = await startPhoneLanHost();
      setHostedLanInfo(info);
      netRef.current?.connectToDirectUrl(`ws://127.0.0.1:${info.port}/ws/duel`);
      netRef.current?.createRoom(fId, stId);
    } catch (err) {
      setNetError(err instanceof Error ? err.message : 'Could not start Wi-Fi host on this phone.');
    }
  }, []);

  const handleJoinPhoneHost = useCallback(
    (hostIp: string, port: number, roomCode: string, fId: FighterId) => {
      soundEngine.unlock();
      soundEngine.playUiClick();
      setNetError(null);
      setHostedLanInfo(null);
      netRef.current?.connectToDirectUrl(`ws://${hostIp}:${port}/ws/duel`);
      netRef.current?.joinRoom(roomCode || 'AUTO', fId);
    },
    []
  );

  const handleStartFight = useCallback(() => {
    if (modeRef.current === 'lan') {
      handleOpenLanLobby();
      return;
    }
    soundEngine.unlock();
    soundEngine.playUiClick();
    setMatchSummary(null);
    setScreen('PLAYING');
    engineRef.current?.startMatch({
      mode,
      difficulty,
      p1Id,
      p2Id,
      stageId,
    });
  }, [mode, difficulty, p1Id, p2Id, stageId, handleOpenLanLobby]);

  const handlePause = useCallback(() => {
    if (screenRef.current === 'PLAYING') {
      soundEngine.playUiClick();
      // In live 1v1 network matches, keep simulation running while menu opens (or let player leave cleanly)
      if (modeRef.current !== 'lan') {
        engineRef.current?.setPaused(true);
      }
      setScreen('PAUSED');
    } else if (screenRef.current === 'PAUSED') {
      soundEngine.playUiClick();
      engineRef.current?.setPaused(false);
      setScreen('PLAYING');
    }
  }, []);

  const handleReturnToTitle = useCallback(() => {
    soundEngine.playUiClick();
    setMatchSummary(null);
    setScreen('TITLE');
    if (modeRef.current === 'lan') {
      netRef.current?.returnToLobby();
      setShowLanLobby(true);
    }
    engineRef.current?.initAttractMode();
  }, []);

  const handleRematch = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playUiClick();
    if (modeRef.current === 'lan') {
      netRef.current?.voteRematch();
      return;
    }
    handleStartFight();
  }, [handleStartFight]);

  const handleVirtualStick = useCallback(
    (dirs: { left: boolean; right: boolean; up: boolean; down: boolean }) => {
      soundEngine.unlock();
      engineRef.current?.setVirtualStick(0, dirs);
    },
    []
  );

  const handleVirtualAction = useCallback((action: keyof InputActionState, active: boolean) => {
    soundEngine.unlock();
    engineRef.current?.setVirtualAction(0, action, active);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (document.activeElement instanceof HTMLInputElement) return;

      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }

      if (e.code === 'Escape') {
        if (screenRef.current === 'PLAYING' || screenRef.current === 'PAUSED') {
          e.preventDefault();
          handlePause();
        }
        return;
      }

      if (e.code === 'Enter' || e.code === 'Space') {
        if (showLanLobby) return;
        if (screenRef.current === 'TITLE') {
          if (e.code === 'Space' && document.activeElement instanceof HTMLButtonElement) {
            return;
          }
          e.preventDefault();
          handleStartFight();
        } else if (screenRef.current === 'MATCH_OVER') {
          if (e.code === 'Space' && document.activeElement instanceof HTMLButtonElement) {
            return;
          }
          e.preventDefault();
          handleRematch();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePause, handleStartFight, handleRematch, handleToggleMute, showLanLobby]);

  const localSlot: 0 | 1 = mode === 'lan' && netSlot === 1 ? 1 : 0;
  const localFighterHud = hud?.fighters[localSlot];
  const rematchVoteCount = netRoom
    ? (netRoom.players[0].rematchVote ? 1 : 0) + (netRoom.players[1].rematchVote ? 1 : 0)
    : 0;
  const hasVotedRematch = Boolean(netRoom && netSlot !== null && netRoom.players[netSlot].rematchVote);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#090a0e]">
      {/* Isolated full-viewport 60fps Canvas stage */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full touch-none"
        aria-label="Ashen Blade 2D fighting game arena"
      />

      {/* Title Screen Shell over live sparring world */}
      {screen === 'TITLE' && (
        <TitleOverlay
          mode={mode}
          difficulty={difficulty}
          p1Id={p1Id}
          p2Id={p2Id}
          stageId={stageId}
          muted={muted}
          touchEnabled={touchEnabled}
          stats={careerStats}
          onModeChange={(nextMode) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setMode(nextMode);
          }}
          onDifficultyChange={(nextDiff) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setDifficulty(nextDiff);
          }}
          onP1Change={(id) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setP1Id(id);
          }}
          onP2Change={(id) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setP2Id(id);
          }}
          onStageChange={(id) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setStageId(id);
          }}
          onToggleMute={handleToggleMute}
          onToggleTouch={handleToggleTouch}
          onRequestFullscreen={handleRequestFullscreen}
          onOpenLanLobby={handleOpenLanLobby}
          onStartFight={handleStartFight}
        />
      )}

      {/* 1v1 Wi-Fi / Room Duel Lobby Modal */}
      {showLanLobby && screen === 'TITLE' && (
        <LanLobbyModal
          connected={netConnected}
          pingMs={pingMs}
          room={netRoom}
          mySlot={netSlot}
          defaultFighterId={p1Id}
          defaultStageId={stageId}
          serverAddress={serverAddress}
          nativeLanAvailable={nativeLanAvailable}
          hostedLanInfo={hostedLanInfo}
          discoveredHosts={discoveredHosts}
          scanningHosts={scanningHosts}
          error={netError}
          onChangeServerAddress={(addr) => {
            soundEngine.playUiClick();
            setNetError(null);
            setServerAddress(addr.trim());
            netRef.current?.setServerAddress(addr);
          }}
          onHostOnPhone={handleHostOnPhone}
          onScanHosts={handleScanHosts}
          onJoinPhoneHost={handleJoinPhoneHost}
          onCreateRoom={(fId, stId) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setNetError(null);
            netRef.current?.createRoom(fId, stId);
          }}
          onJoinRoom={(code, fId) => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            setNetError(null);
            netRef.current?.joinRoom(code, fId);
          }}
          onSelectFighter={(fId) => {
            soundEngine.playUiClick();
            netRef.current?.selectFighter(fId);
          }}
          onSelectStage={(stId) => {
            soundEngine.playUiClick();
            netRef.current?.selectStage(stId);
          }}
          onStartMatch={() => {
            soundEngine.unlock();
            soundEngine.playUiClick();
            netRef.current?.startMatch();
          }}
          onLeaveRoom={() => {
            soundEngine.playUiClick();
            netRef.current?.leaveRoom();
            if (hostedLanInfo) {
              void stopPhoneLanHost();
              setHostedLanInfo(null);
            }
            setNetRoom(null);
            setNetSlot(null);
            setNetError(null);
          }}
          onClose={() => {
            setShowLanLobby(false);
            if (!netRoom) {
              setMode('arcade');
            }
          }}
        />
      )}

      {/* Low-Occlusion Combat HUD */}
      {screen !== 'TITLE' && hud && (
        <FightHud
          hud={hud}
          mode={mode}
          muted={muted}
          touchEnabled={touchEnabled}
          localSlot={localSlot}
          pingMs={pingMs}
          onToggleMute={handleToggleMute}
          onToggleTouch={handleToggleTouch}
          onRequestFullscreen={handleRequestFullscreen}
          onPause={handlePause}
        />
      )}

      {/* Sculpted Android Multi-Touch Fightstick & Arcade Action Pad */}
      {screen === 'PLAYING' && touchEnabled && localFighterHud && (
        <TouchControls
          spiritMeter={localFighterHud.meter}
          fighterAccent={localFighterHud.accent}
          onStickChange={handleVirtualStick}
          onActionChange={handleVirtualAction}
        />
      )}

      {/* Pause Modal */}
      {screen === 'PAUSED' && (
        <PauseModal
          p1Id={p1Id}
          p2Id={p2Id}
          onResume={handlePause}
          onRestart={mode === 'lan' ? handleReturnToTitle : handleStartFight}
          onExitToTitle={handleReturnToTitle}
        />
      )}

      {/* Match Over Modal */}
      {screen === 'MATCH_OVER' && matchSummary && (
        <MatchOverModal
          summary={matchSummary}
          p1Id={p1Id}
          p2Id={p2Id}
          localSlot={localSlot}
          rematchVoteCount={rematchVoteCount}
          hasVotedRematch={hasVotedRematch}
          onRematch={handleRematch}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Android Portrait Orientation Hint (dismissible) */}
      {isPortraitMobile && !dismissPortraitHint && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090a0e]/92 p-6 text-center">
          <div className="max-w-xs flex flex-col items-center gap-4">
            <RotateCw className="w-10 h-10 text-[#e63946]" />
            <h2 className="font-display text-3xl font-extrabold italic tracking-wider text-white">
              ROTATE TO LANDSCAPE
            </h2>
            <p className="text-sm text-[#f5efe6]/75">
              Turn your Android device sideways for full widescreen combat and ergonomic thumb
              controls.
            </p>
            <div className="flex flex-col w-full gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await handleRequestFullscreen();
                  setDismissPortraitHint(true);
                }}
                className="w-full py-2.5 text-xs font-bold text-white bg-[#e63946] hover:bg-[#f24653] rounded cursor-pointer"
              >
                Enter Landscape Fullscreen
              </button>
              <button
                type="button"
                onClick={() => setDismissPortraitHint(true)}
                className="w-full py-2 text-xs font-medium text-[#f5efe6]/65 hover:text-white cursor-pointer"
              >
                Continue in Portrait
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Status Toast */}
      <OfflineIndicator />
    </main>
  );
}
