import { Check, Copy, Link2, Radio, Server, Users, X } from 'lucide-react';
import { useState } from 'react';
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
  error: string | null;
  onChangeServerAddress: (address: string) => void;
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
  error,
  onChangeServerAddress,
  onCreateRoom,
  onJoinRoom,
  onSelectFighter,
  onSelectStage,
  onStartMatch,
  onLeaveRoom,
  onClose,
}: LanLobbyModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [showServerBar, setShowServerBar] = useState(() => isLocalApkRuntime() || Boolean(serverAddress));
  const [serverDraft, setServerDraft] = useState(serverAddress);

  const copyText = async (text: string, kind: 'code' | 'link') => {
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
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090a0e]/88 p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="1v1 Wi-Fi Room Duel"
    >
      <div className="w-full max-w-[660px] bg-[#13151e] border border-[#f5efe6]/20 rounded-md overflow-hidden shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#0f1119] border-b border-[#f5efe6]/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio className={`w-4 h-4 shrink-0 ${connected ? 'text-[#22c55e]' : 'text-[#f59e0b]'}`} />
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold italic tracking-wider text-white truncate">
              1v1 WI-FI / ROOM DUEL
            </h2>
            {pingMs !== null && (
              <span className="font-mono-num text-xs text-[#f5efe6]/60 whitespace-nowrap shrink-0">
                · {pingMs} ms
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!room && (
              <button
                type="button"
                onClick={() => setShowServerBar((prev) => !prev)}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
                  showServerBar
                    ? 'bg-[#1f2333] border-[#fbbf24]/50 text-[#fbbf24]'
                    : 'bg-[#151822] border-[#f5efe6]/15 text-[#f5efe6]/70 hover:text-white'
                }`}
                title="Configure LAN or custom 1v1 server"
              >
                <Server className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">LAN Server</span>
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

        <div className="p-5 flex flex-col gap-4">
          {showServerBar && !room && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onChangeServerAddress(serverDraft);
              }}
              className="flex flex-col sm:flex-row sm:items-center gap-2 px-3.5 py-2.5 bg-[#0f1119] border border-[#f5efe6]/14 rounded"
            >
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-semibold text-[#f5efe6]/75">
                  LAN / Room Server Address
                </div>
                <input
                  type="text"
                  value={serverDraft}
                  onChange={(e) => setServerDraft(e.target.value)}
                  placeholder="Default (current site) or e.g. 192.168.1.5:3000"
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
            /* CREATE OR JOIN ROOM VIEW */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Host New Room */}
              <div className="flex flex-col justify-between gap-4 p-4 bg-[#0f1119] border border-[#f5efe6]/12 rounded">
                <div>
                  <div className="font-display text-xl font-extrabold tracking-wide text-white">
                    HOST A 1v1 ROOM
                  </div>
                  <p className="text-xs text-[#f5efe6]/65 mt-1 leading-relaxed">
                    Create a private 4-letter room code and share it with a friend on the same Wi-Fi
                    or another Android phone.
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

              {/* Join Existing Room */}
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
                      setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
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
          ) : (
            /* ACTIVE ROOM LOBBY */
            <div className="flex flex-col gap-4">
              {/* Room Code & Share Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#0f1119] border border-[#fbbf24]/30 rounded">
                <div className="flex items-baseline gap-3">
                  <span className="text-xs font-semibold text-[#f5efe6]/60">ROOM CODE</span>
                  <span className="font-mono-num text-2xl sm:text-3xl font-extrabold tracking-[0.25em] text-[#fbbf24]">
                    {room.code}
                  </span>
                </div>
                <div className="flex items-center gap-2">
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
                            <div>Share code {room.code} to join</div>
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
