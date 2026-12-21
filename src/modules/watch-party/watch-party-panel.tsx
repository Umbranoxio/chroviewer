import { useState, type RefObject } from 'react';

import { Crown, LogOut, MicOff, Trash2, Users, Volume2 } from 'lucide-react';
import { useTranslations } from 'use-intl';

import type { WatchPartyParticipant } from '../live/generated/proto/scoresaber/live/v1/watch_party_pb';
import { LiveChat } from '../live/live-chat';
import { PlayerIdentity } from '../replay/player-identity';
import type { WatchPartyExperience } from './use-watch-party-experience';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface WatchPartyPanelProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  open: boolean;
  party: WatchPartyExperience;
  onLeave: () => void;
}

export function WatchPartyPanel({ inputRef, open, party, onLeave }: WatchPartyPanelProps) {
  const t = useTranslations('watchParty');
  const liveT = useTranslations('live');
  const owner = party.session?.owner;
  const viewerPlayerId = party.session?.viewer?.playerId;
  const viewerMuted = party.participants.some(
    (participant) => participant.authenticated && participant.playerId === viewerPlayerId && participant.muted,
  );
  const canModerate = party.connected && party.selfCapabilities?.canModerate === true;

  const participantsLabel = t('participants', { count: party.participants.length });

  function canMute(participant: WatchPartyParticipant) {
    return canModerate && participant.authenticated && participant.playerId !== viewerPlayerId;
  }

  return (
    <>
      <div className="flex shrink-0 flex-col gap-3 border-b px-4 pb-3">
        {owner !== undefined && (
          <div className="flex items-center justify-between gap-2">
            <PlayerIdentity
              label={t('hostedBy')}
              player={{ id: owner.playerId, name: owner.displayName || owner.playerId, avatar: '', country: '' }}
            />
            <div className="flex shrink-0 items-center">
              <Popover>
                <PopoverTrigger
                  render={<Button variant="ghost" size="sm" aria-label={participantsLabel} title={participantsLabel} />}
                >
                  <Users data-icon="inline-start" />
                  {party.participants.length}
                </PopoverTrigger>
                <PopoverContent size="menu">
                  <span className="px-1 text-sm font-medium">{participantsLabel}</span>
                  <ul className="flex flex-col">
                    {party.participants.map((participant) => (
                      <li key={participant.connectionId} className="flex h-8 items-center gap-2 px-1 text-sm">
                        <span className="min-w-0 truncate">{participantName(participant)}</span>
                        {participant.host && <Crown className="size-3.5 shrink-0" aria-label={t('host')} />}
                        {canMute(participant) ? (
                          <MuteButton participant={participant} party={party} />
                        ) : (
                          participant.muted && (
                            <MicOff
                              className="text-muted-foreground ml-auto size-3.5 shrink-0"
                              aria-label={t('muted')}
                            />
                          )
                        )}
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
              <Button variant="ghost" size="icon-sm" aria-label={t('leave')} title={t('leave')} onClick={onLeave}>
                <LogOut />
              </Button>
            </div>
          </div>
        )}
        {party.selfCapabilities?.host === true && <HostMapForm party={party} />}
      </div>
      <LiveChat
        chat={party}
        disabledPrompt={
          party.session?.viewer === null ? liveT('chat.signIn') : viewerMuted ? t('chat.muted') : t('chat.unavailable')
        }
        inputRef={inputRef}
        open={open}
        renderMessageActions={(message) => {
          const sender = party.participants.find(
            (participant) => canMute(participant) && participant.playerId === message.senderPlayerId,
          );
          return sender === undefined ? null : <MuteButton participant={sender} party={party} />;
        }}
      />
    </>
  );
}

function participantName(participant: WatchPartyParticipant) {
  return participant.displayName || participant.playerId;
}

function MuteButton({ participant, party }: { participant: WatchPartyParticipant; party: WatchPartyExperience }) {
  const t = useTranslations('watchParty');
  const label = t(participant.muted ? 'unmuteParticipant' : 'muteParticipant', { name: participantName(participant) });
  return (
    <Button
      className="ml-auto"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title={label}
      onClick={() => {
        if (participant.muted) party.unmuteParticipant(participant.connectionId);
        else party.muteParticipant(participant.connectionId);
      }}
    >
      {participant.muted ? <Volume2 /> : <MicOff />}
    </Button>
  );
}

function HostMapForm({ party }: { party: WatchPartyExperience }) {
  const t = useTranslations('watchParty');
  const [mapInput, setMapInput] = useState('');
  const loading = party.hostMapLoading || party.status === 'loading';
  const disabled = !party.connected || loading;

  return (
    <form
      className="flex gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const input = mapInput.trim();
        if (input !== '') void party.setMap(input);
      }}
    >
      <Input
        size="sm"
        value={mapInput}
        disabled={loading}
        aria-label={t('mapInput')}
        placeholder={t('mapInputPlaceholder')}
        onChange={(event) => {
          setMapInput(event.currentTarget.value);
        }}
      />
      <Button type="submit" size="sm" disabled={disabled || mapInput.trim() === ''}>
        {t('set')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={disabled || party.serverState?.map === undefined}
        aria-label={t('clear')}
        title={t('clear')}
        onClick={() => {
          party.clearMap();
        }}
      >
        <Trash2 />
      </Button>
    </form>
  );
}
