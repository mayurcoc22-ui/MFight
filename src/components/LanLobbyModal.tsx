import {
  Check,
  Copy,
  Link2,
  Radio,
  RefreshCw,
  Server,
  Smartphone,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DiscoveredLanHost, HostedLanInfo } from '../game/androidLan';
import { isLocalApkRuntime, type NetRoomState } from '../game/net';
import { FIGHTER_LIST, FIGHTER_ROSTER, STAGE_LIST } from '../game/roster';
import type { FighterId, StageId } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface LanLobbyModalProps {
  connected: boolean;
  pingMs: number | null;
  room: NetRoomState | null;
  mySlot: 0 | 1 | null;
  defaultFighterId: FighterId;
  defaultStageId: StageId;
  serverAddress: string;
  nativeLanAvailable: boolean;
  hostedLanInfo: HostedLanInfo | null;
  discoveredHosts: DiscoveredLanHost[];
  scanningHosts: boolean;
  error: string | null;
  onChangeServerAddress: (address: string) => void;
  onHostOnPhone: (fighterId: FighterId, stageId: StageId) => void;
  onScanHosts: () => void;
  onJoinPhoneHost: (hostIp: string, port: number, roomCode: string, fighterId: FighterId) => void;
  onCreateRoom: (fighterId: FighterId, stageId: StageId) => void;
  onJoinRoom: (code: string, fighterId: FighterId) => void;
  onSelectFighter: (fighterId: FighterId) => void;
  onSelectStage: (stageId: StageId) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export function LanLobbyModal({
  connected,
  pingMs,
  room,
  mySlot,
  defaultFighterId,
  defaultStageId,
  serverAddress,
  nativeLanAvailable,
  hostedLanInfo,
  discoveredHosts,
  scanningHosts,
  error,
  onChangeServerAddress,
  onHostOnPhone,
  onScanHosts,
  onJoinPhoneHost,
  onCreateRoom,
  onJoinRoom,
  onSelectFighter,
  onSelectStage,
  onStartMatch,
  onLeaveRoom,
  onClose,
}: LanLobbyModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [directIp, setDirectIp] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | 'ip' | null>(null);
  const [showServerBar, setShowServerBar] = useState(
    () => !nativeLanAvailable && (isLocalApkRuntime() || Boolean(serverAddress))
  );
  const [serverDraft, setServerDraft] = useState(serverAddress);

  // Auto-scan Wi-Fi for nearby hosting phones when opened inside the Android APK
  useEffect(() => {
    if (nativeLanAvailable && !room) {
      onScanHosts();
    }
  }, [nativeLanAvailable, room, onScanHosts]);

  const copyText = async (text: string, kind: 'code' | 'link' | 'ip') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback ignored on restricted contexts
    }
  };

  const inviteUrl =
    room && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : '';

  const p1Seat = room?.players[0];
  const p2Seat = room?.players[1];
  const myFighterId: FighterId =
    room && mySlot !== null ? room.players[mySlot].fighterId : defaultFighterId;
  const bothConnected = Boolean(p1Seat?.connected && p2Seat?.connected);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center short:items-start justify-center bg-[#090a0e]/88 p-3 sm:p-6 short:p-2 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="1v1 Wi-Fi LAN Duel"
    >
      <div className="w-full max-w-[680px] max-h-[94dvh] overflow-y-auto bg-[#13151e] border border-[#f5efe6]/20 rounded-md shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 short:px-4 short:py-2 bg-[#0f1119] border-b border-[#f5efe6]/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio
              className={`w-4 h-4 shrink-0 ${connected ? 'text-[#22c55e]' : 'text-[#f59e0b]'}`}
            />
            <h2 className="font-display text-2xl sm:text-3xl short:text-xl font-extrabold italic tracking-wider text-white truncate">
              1v1 WI-FI / LAN DUEL
            </h2>
            {pingMs !== null && (
              <span className="font-mono-num text-xs text-[#f5efe6]/60 whitespace-nowrap shrink-0">
                · {pingMs} ms
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!room && !nativeLanAvailable && (
              <button
                type="button"
                onClick={() => setShowServerBar((prev) => !prev)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
                  showServerBar
                    ? 'bg-[#1f2333] border-[#fbbf24]/50 text-[#fbbf24]'
                    : 'bg-[#151822] border-[#f5efe6]/15 text-[#f5efe6]/70 hover:text-white'
                }`}
                title="Configure custom room server"
              >
                <Server className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Server</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onLeaveRoom();
                onClose();
              }}
              className="p-1.5 text-[#f5efe6]/70 hover:text-white rounded cursor-pointer"
              aria-label="Close multiplayer lobby"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 short:p-3 flex flex-col gap-4 short:gap-2.5">
          {showServerBar && !room && !nativeLanAvailable && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onChangeServerAddress(serverDraft);
              }}
              className="flex flex-col sm:flex-row sm:items-center gap-2 px-3.5 py-2.5 bg-[#0f1119] border border-[#f5efe6]/14 rounded"
            >
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-semibold text-[#f5efe6]/75">
                  Custom Room Server Address
                </div>
                <input
                  type="text"
                  value={serverDraft}
                  onChange={(e) => setServerDraft(e.target.value)}
                  placeholder="Default (current site) or e.g. 192.168.1.5:3847"
                  className="mt-1 w-full px-2.5 py-1.5 bg-[#171924] border border-[#f5efe6]/18 focus:border-[#fbbf24] rounded text-xs text-white outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-[#262a3a] hover:bg-[#32384d] text-white text-xs font-semibold rounded cursor-pointer whitespace-nowrap sm:self-end"
              >
                Connect
              </button>
            </form>
          )}

          {error && (
            <div className="px-3.5 py-2 bg-[#e63946]/15 border border-[#e63946]/45 rounded text-xs font-medium text-[#fecdd3]">
              {error}
            </div>
          )}

          {!room ? (
            nativeLanAvailable ? (
              /* ANDROID APK PURE PHONE-TO-PHONE WI-FI LAN VIEW (ZERO LAPTOP) */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 short:gap-2.5">
                {/* Phone 1: Host directly on this Android device */}
                <div className="flex flex-col justify-between gap-4 short:gap-2.5 p-4 short:p-3 bg-[#0f1119] border border-[#f5efe6]/12 rounded">
                  <div>
                    <div className="flex items-center gap-2 text-[#fbbf24] text-xs font-semibold">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>NO LAPTOP · NO INTERNET NEEDED</span>
                    </div>
                    <div className="font-display text-2xl font-extrabold tracking-wide text-white mt-1">
                      HOST ON THIS PHONE
                    </div>
                    <p className="text-xs text-[#f5efe6]/65 mt-1 leading-relaxed">
                      Start a local Wi-Fi duel right on this phone. Your friend on the same Wi-Fi
                      (or your mobile hotspot) joins directly in one tap.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onHostOnPhone(defaultFighterId, defaultStageId)}
                    className="w-full py-2.5 px-4 bg-[#e63946] hover:bg-[#f24653] text-white font-display text-xl font-extrabold italic tracking-wider rounded transition-colors cursor-pointer"
                  >
                    HOST WI-FI DUEL
                  </button>
                </div>

                {/* Phone 2: Auto-discover nearby hosting phones or join by Wi-Fi IP */}
                <div className="flex flex-col justify-between gap-3 short:gap-2 p-4 short:p-3 bg-[#0f1119] border border-[#f5efe6]/12 rounded">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-display text-xl font-extrabold tracking-wide text-white">
                        JOIN NEARBY PHONE
                      </div>
                      <button
                        type="button"
                        onClick={onScanHosts}
                        disabled={scanningHosts}
                        className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#fbbf24] bg-[#1a1d2a] border border-[#fbbf24]/30 rounded cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${scanningHosts ? 'animate-spin' : ''}`}
                        />
                        <span>{scanningHosts ? 'Scanning...' : 'Scan Wi-Fi'}</span>
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-col gap-1.5 min-h-[70px]">
                      {discoveredHosts.length > 0 ? (
                        discoveredHosts.map((host) => (
                          <button
                            key={`${host.ip}:${host.port}`}
                            type="button"
                            onClick={() =>
                              onJoinPhoneHost(host.ip, host.port, host.roomCode, defaultFighterId)
                            }
                            className="flex items-center justify-between gap-2 px-3 py-2 bg-[#171b28] hover:bg-[#1f2538] border border-[#22c55e]/45 rounded text-left cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Wifi className="w-4 h-4 text-[#22c55e] shrink-0" />
                              <div className="min-w-0">
                                <div className="font-mono-num text-xs font-bold text-white truncate">
                                  {host.ip}
                                </div>
                                <div className="text-[10px] text-[#f5efe6]/60">
                                  Room {host.roomCode}
                                </div>
                              </div>
                            </div>
                            <span className="px-2.5 py-1 bg-[#22c55e] text-[#090a0e] font-display text-sm font-extrabold tracking-wider rounded shrink-0">
                              JOIN
                            </span>
                          </button>
                        ))
                      ) : (
                        <div className="flex items-center justify-center text-center px-3 py-4 bg-[#141621] border border-dashed border-[#f5efe6]/12 rounded text-[11px] text-[#f5efe6]/55">
                          {scanningHosts
                            ? 'Searching your Wi-Fi for a hosting phone...'
                            : 'No host found yet. Tap Host on Phone 1, then tap Scan Wi-Fi.'}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Direct IP fallback if router blocks UDP discovery */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleaned = directIp.trim();
                      if (cleaned.length >= 7) {
                        const [hostPart, portPart] = cleaned.split(':');
                        const parsedPort = portPart ? Number(portPart) || 3847 : 3847;
                        onJoinPhoneHost(hostPart, parsedPort, 'AUTO', defaultFighterId);
                      }
                    }}
                    className="flex items-center gap-2 pt-2 border-t border-[#f5efe6]/10"
                  >
                    <input
                      type="text"
                      value={directIp}
                      onChange={(e) => setDirectIp(e.target.value)}
                      placeholder="Or Host IP (e.g. 192.168.1.5)"
                      autoComplete="off"
                      className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#171924] border border-[#f5efe6]/18 focus:border-[#fbbf24] rounded font-mono-num text-xs text-white outline-none"
                    />
                    <button
                      type="submit"
                      disabled={directIp.trim().length < 7}
                      className="px-3 py-1.5 bg-[#262a3a] hover:bg-[#32384d] disabled:opacity-45 text-white font-display text-base font-extrabold tracking-wider rounded cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      JOIN IP
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              /* WEB / PWA ROOM CODE VIEW */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col justify-between gap-4 p-4 bg-[#0f1119] border border-[#f5efe6]/12 rounded">
                  <div>
                    <div className="font-display text-xl font-extrabold tracking-wide text-white">
                      HOST A 1v1 ROOM
                    </div>
                    <p className="text-xs text-[#f5efe6]/65 mt-1 leading-relaxed">
                      Create a private 4-letter room code and share it with a friend on the same
                      Wi-Fi or another Android phone.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateRoom(defaultFighterId, defaultStageId)}
                    className="w-full py-2.5 px-4 bg-[#e63946] hover:bg-[#f24653] text-white font-display text-xl font-extrabold italic tracking-wider rounded transition-colors cursor-pointer"
                  >
                    CREATE ROOM
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCode.trim().length >= 4) {
                      onJoinRoom(joinCode.trim(), defaultFighterId);
                    }
                  }}
                  className="flex flex-col justify-between gap-4 p-4 bg-[#0f1119] border border-[#f5efe6]/12 rounded"
                >
                  <div>
                    <div className="font-display text-xl font-extrabold tracking-wide text-white">
                      JOIN BY CODE
                    </div>
                    <p className="text-xs text-[#f5efe6]/65 mt-1 leading-relaxed">
                      Enter the 4-character room code shown on the host device.
                    </p>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) =>
                        setJoinCode(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                        )
                      }
                      placeholder="E.G. K7M4"
                      maxLength={6}
                      autoComplete="off"
                      className="mt-3 w-full px-3.5 py-2.5 bg-[#171924] border border-[#f5efe6]/20 focus:border-[#fbbf24] rounded font-mono-num text-lg font-bold tracking-[0.28em] text-white uppercase outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={joinCode.trim().length < 4}
                    className="w-full py-2.5 px-4 bg-[#262a3a] hover:bg-[#32384d] disabled:opacity-45 text-white font-display text-xl font-extrabold italic tracking-wider rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    JOIN DUEL
                  </button>
                </form>
              </div>
            )
          ) : (
            /* ACTIVE ROOM LOBBY */
            <div className="flex flex-col gap-4 short:gap-2.5">
              {/* Room Code & Host IP Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 short:gap-2 px-4 py-3 short:px-3 short:py-2 bg-[#0f1119] border border-[#fbbf24]/30 rounded">
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  {hostedLanInfo && (
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-semibold text-[#22c55e]">HOST WI-FI IP</span>
                      <span className="font-mono-num text-xl sm:text-2xl font-extrabold text-white">
                        {hostedLanInfo.ip}
                      </span>
                    </div>
                  )}
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-semibold text-[#f5efe6]/60">ROOM</span>
                    <span className="font-mono-num text-2xl sm:text-3xl font-extrabold tracking-[0.22em] text-[#fbbf24]">
                      {room.code}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {hostedLanInfo ? (
                    <button
                      type="button"
                      onClick={() => copyText(hostedLanInfo.ip, 'ip')}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#fbbf24] hover:text-white bg-[#1a1d2a] border border-[#fbbf24]/30 rounded cursor-pointer whitespace-nowrap"
                    >
                      {copiedType === 'ip' ? (
                        <Check className="w-3.5 h-3.5 text-[#22c55e]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedType === 'ip' ? 'IP Copied' : 'Copy Host IP'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => copyText(room.code, 'code')}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#f5efe6]/85 hover:text-white bg-[#1a1d2a] border border-[#f5efe6]/15 rounded cursor-pointer whitespace-nowrap"
                      >
                        {copiedType === 'code' ? (
                          <Check className="w-3.5 h-3.5 text-[#22c55e]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedType === 'code' ? 'Copied' : 'Copy Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(inviteUrl, 'link')}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#fbbf24] hover:text-white bg-[#1a1d2a] border border-[#fbbf24]/30 rounded cursor-pointer whitespace-nowrap"
                      >
                        {copiedType === 'link' ? (
                          <Check className="w-3.5 h-3.5 text-[#22c55e]" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedType === 'link' ? 'Link Copied' : 'Copy Invite Link'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Player Seats */}
              <div className="grid grid-cols-2 gap-3">
                {[0, 1].map((slotIdx) => {
                  const seat = room.players[slotIdx as 0 | 1];
                  const profile = FIGHTER_ROSTER[seat.fighterId];
                  const isMe = mySlot === slotIdx;
                  return (
                    <div
                      key={slotIdx}
                      className={`flex items-center gap-3 p-3 rounded border ${
                        isMe
                          ? 'bg-[#181b28] border-[#e63946]/70'
                          : 'bg-[#10121a] border-[#f5efe6]/12'
                      }`}
                    >
                      {seat.connected ? (
                        <>
                          <div
                            className="w-12 h-12 shrink-0 border-2 overflow-hidden"
                            style={{ borderColor: profile.palette.accent }}
                          >
                            <FighterPortrait
                              src={profile.portrait}
                              name={profile.name}
                              accent={profile.palette.accent}
                              flipped={slotIdx === 1}
                              className="w-full h-full"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-[#f5efe6]/60">
                              {slotIdx === 0 ? 'P1 · Host' : 'P2 · Guest'}
                              {isMe ? ' (You)' : ''}
                            </div>
                            <div className="font-display text-xl font-extrabold leading-tight text-white truncate">
                              {profile.name}
                            </div>
                            <div className="text-[11px] text-[#22c55e]">Ready</div>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-2.5 py-2 text-[#f5efe6]/55">
                          <Users className="w-5 h-5 shrink-0" />
                          <div className="text-xs">
                            <div className="font-semibold text-[#f5efe6]/80">
                              Waiting for Player 2
                            </div>
                            <div>
                              {hostedLanInfo
                                ? `Same Wi-Fi → Scan or IP ${hostedLanInfo.ip}`
                                : `Share code ${room.code} to join`}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Fighter Selection for Local Player */}
              <div className="flex flex-col gap-2">
                <div className="text-xs font-semibold text-[#f5efe6]/70">Choose Your Fighter</div>
                <div className="grid grid-cols-3 gap-2">
                  {FIGHTER_LIST.map((f) => {
                    const active = myFighterId === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onSelectFighter(f.id)}
                        className={`flex items-center gap-2 p-2 rounded border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1f1c28] border-[#e63946] text-white'
                            : 'bg-[#0f1119] border-[#f5efe6]/12 text-[#f5efe6]/75 hover:border-[#f5efe6]/30'
                        }`}
                      >
                        <FighterPortrait
                          src={f.portrait}
                          name={f.name}
                          accent={f.palette.accent}
                          className="w-9 h-9 shrink-0 rounded-sm"
                        />
                        <div className="min-w-0">
                          <div className="font-display text-base font-extrabold leading-none">
                            {f.name}
                          </div>
                          <div className="text-[10px] text-[#f5efe6]/55 truncate">
                            {f.archetype}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stage Selector (Host controls) + Start Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#f5efe6]/10">
                <div className="flex items-center gap-1 p-1 bg-[#0f1119] border border-[#f5efe6]/12 rounded">
                  {STAGE_LIST.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      disabled={mySlot !== 0}
                      onClick={() => onSelectStage(st.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-[3px] transition-colors ${
                        room.stageId === st.id
                          ? 'bg-[#262a3a] text-white'
                          : 'text-[#f5efe6]/60 hover:text-white'
                      } ${mySlot === 0 ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                    >
                      {st.name}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="px-3.5 py-2 text-xs font-semibold text-[#f5efe6]/75 hover:text-white border border-[#f5efe6]/15 rounded cursor-pointer"
                  >
                    Leave Room
                  </button>
                  {mySlot === 0 ? (
                    <button
                      type="button"
                      disabled={!bothConnected}
                      onClick={onStartMatch}
                      className="px-6 py-2 bg-[#e63946] hover:bg-[#f24653] disabled:opacity-45 text-white font-display text-xl font-extrabold italic tracking-wider rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {bothConnected ? 'START 1v1 DUEL' : 'WAITING FOR P2...'}
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-[#fbbf24] px-2">
                      Waiting for Host to start...
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
