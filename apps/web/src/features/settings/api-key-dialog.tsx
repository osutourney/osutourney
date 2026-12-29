import '@osutourney/i18n/dashboard';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Segmented,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Stack,
  Toolbar,
} from '@osutourney/ui';
import { IconEye, IconPencil } from '@tabler/icons-react';
import type { ApiKeyAccessMode } from '@osutourney/api-client';
import { FormField } from '@/components/form-field';
import '../../app/[lng]/settings/settings.css';
import { type GuildOption } from './settings-options';
import type { UseQueryResult } from '@tanstack/react-query';
import type { UseMutationResult } from '@tanstack/react-query';

export function ApiKeyDialog({
  keyOpen,
  setKeyOpen,
  t,
  keyName,
  setKeyName,
  adminGuilds,
  keyGuildId,
  setKeyGuildId,
  setKeyAllTournaments,
  setKeyTournamentIds,
  keyAllTournaments,
  guildTournaments,
  keyTournamentIds,
  toggleTournament,
  keyAccessMode,
  setKeyAccessMode,
  createKey,
}: {
  keyOpen: boolean;
  setKeyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  keyName: string;
  setKeyName: React.Dispatch<React.SetStateAction<string>>;
  adminGuilds: UseQueryResult<GuildOption[], Error>;
  keyGuildId: string;
  setKeyGuildId: React.Dispatch<React.SetStateAction<string>>;
  setKeyAllTournaments: React.Dispatch<React.SetStateAction<boolean>>;
  setKeyTournamentIds: React.Dispatch<React.SetStateAction<number[]>>;
  keyAllTournaments: boolean;
  guildTournaments: UseQueryResult<{ id: number; name: string; }[], Error>;
  keyTournamentIds: number[];
  toggleTournament: (id: number, checked: boolean) => void;
  keyAccessMode: ApiKeyAccessMode;
  setKeyAccessMode: React.Dispatch<React.SetStateAction<ApiKeyAccessMode>>;
  createKey: UseMutationResult<{ id: string; key: string; }, Error, void, unknown>;
}) {
  return (
    <Dialog open={keyOpen} onOpenChange={setKeyOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("settings.createKeyTitle")}</DialogTitle>
          <DialogDescription>{t("settings.createKeyDesc")}</DialogDescription>
        </DialogHeader>
        <Stack spacing="tight">
          <FormField label={t("settings.keyName")} description={t("settings.keyNameHint")}>
            <Input value={keyName} onChange={(e) => setKeyName(e.target.value)} />
          </FormField>
          <FormField label={t("settings.keyGuild")} description={t("settings.keyGuildHint")}>
            {(adminGuilds.data ?? []).length === 0 && !adminGuilds.isLoading ? (
              <EmptyState
                title={t("settings.noAdminGuilds")}
                description={t("settings.noAdminGuildsHint")}
              />
            ) : (
              <Select
                value={keyGuildId || undefined}
                onValueChange={(value) => {
                  setKeyGuildId(value ?? "")
                  setKeyAllTournaments(true)
                  setKeyTournamentIds([])
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("settings.keyGuildPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {(adminGuilds.data ?? []).map((guild) => (
                    <SelectItem key={String(guild.id)} value={String(guild.id)}>
                      {String(guild.name || guild.id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          {keyGuildId ? (
            <FormField
              label={t("settings.keyTournaments")}
              description={t("settings.keyTournamentsHint")}
            >
              <Stack spacing="tight">
                <Segmented
                  aria-label={t("settings.keyTournaments")}
                  value={keyAllTournaments ? "all" : "some"}
                  onValueChange={(next) => {
                    setKeyAllTournaments(next === "all")
                    if (next === "all") setKeyTournamentIds([])
                  }}
                  options={[
                    { value: "all", label: t("settings.keyScopeAll") },
                    { value: "some", label: t("settings.keyTournamentsSelected") },
                  ]}
                />
                {!keyAllTournaments ? (
                  <Stack spacing="tight" className="user-settings__tournament-list">
                    {(guildTournaments.data ?? []).map((tournament) => (
                      <label key={tournament.id} className="user-settings__check-row">
                        <Checkbox
                          checked={keyTournamentIds.includes(tournament.id)}
                          onCheckedChange={(checked) =>
                            toggleTournament(tournament.id, checked === true)
                          }
                        />
                        <span>{tournament.name}</span>
                      </label>
                    ))}
                  </Stack>
                ) : null}
              </Stack>
            </FormField>
          ) : null}
          <FormField label={t("settings.keyAccessMode")} description={t("settings.keyAccessHint")}>
            <Segmented
              aria-label={t("settings.keyAccessMode")}
              value={keyAccessMode}
              onValueChange={setKeyAccessMode}
              options={[
                { value: "read", label: t("settings.keyAccessRead"), icon: <IconEye size={16} /> },
                { value: "write", label: t("settings.keyAccessWrite"), icon: <IconPencil size={16} /> },
              ]}
            />
          </FormField>
          <Toolbar className="user-settings__dialog-actions">
            <Button variant="outline" onClick={() => setKeyOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={
                !keyName.trim()
                || !keyGuildId
                || (!keyAllTournaments && keyTournamentIds.length === 0)
              }
              loading={createKey.isPending}
              onClick={() => createKey.mutate()}
            >
              {t("settings.createKey")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
