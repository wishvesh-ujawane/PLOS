import { useState } from "react";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { signOut } from "~/features/auth/use-auth";
import { ApiError } from "~/lib/api/client";
import { useOnline, useSettingsChanges } from "./hooks";

const WORD = "DELETE";

/**
 * Data & account (API §7.19). Export and restore are files on a computer, so
 * they stay on the web; deleting the account works here, online.
 */
export function DataSection() {
  const { online, hint } = useOnline();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Export and restore
        </AppText>
        <AppText tone="inkMuted">
          Download everything PLOS holds about you, or restore a backup, on the PLOS website.
        </AppText>
      </Card>
      <Card>
        <AppText variant="heading" strong accessibilityRole="header">
          Delete my account
        </AppText>
        <AppText tone="inkMuted">
          Delete your account and everything in it, including pictures. Download your data first if
          you want to keep a copy.
        </AppText>
        <Button
          label="Delete my account"
          variant="destructive-ghost"
          disabled={!online}
          accessibilityHint={hint}
          onPress={() => setOpen(true)}
        />
      </Card>
      {open ? <DeleteSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const [word, setWord] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ password?: string; message?: string }>({});
  return (
    <Sheet open title="Delete your account?" onClose={onClose}>
      <AppText>All your data is deleted for good. This can&apos;t be undone.</AppText>
      <Field
        label={`Type ${WORD} to confirm`}
        value={word}
        autoCapitalize="characters"
        autoCorrect={false}
        onChangeText={setWord}
      />
      <Field
        label="Password"
        value={password}
        secureTextEntry
        autoComplete="current-password"
        error={error.password}
        onChangeText={setPassword}
      />
      {error.message ? <Notice tone="danger">{error.message}</Notice> : null}
      <Button
        label="Delete account"
        variant="destructive"
        disabled={!online || word !== WORD || !password}
        accessibilityHint={hint}
        loading={changes.deleteAccount.isPending}
        onPress={() => {
          setError({});
          changes.deleteAccount.mutate(password, {
            // The server already ended the session; this erases the phone's copy too.
            onSuccess: () => void signOut(),
            onError: (e) =>
              setError(
                e instanceof ApiError && e.fields?.password
                  ? { password: e.fields.password }
                  : {
                      message: e instanceof ApiError ? e.message : "Couldn't delete it. Try again.",
                    },
              ),
          });
        }}
      />
    </Sheet>
  );
}
