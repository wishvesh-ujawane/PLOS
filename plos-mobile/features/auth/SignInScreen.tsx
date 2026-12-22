import { useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInputInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DEFAULT_MESSAGES } from "@/lib/errors";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import type { SignInFields } from "~/lib/auth/session";
import { build } from "~/lib/build";
import { size, space, useTheme } from "~/lib/theme";
import { signIn, useAuthState } from "./use-auth";

const UNEXPECTED = "Something went wrong. Try again.";

/**
 * Sign-in (DESIGN §14.14, PRD FR-MOB-07): a centred card with the product name
 * as text, email and password, and a link to the web's password reset. The
 * banner above the card says why when the session ended.
 */
export function SignInScreen() {
  const { colors } = useTheme();
  const state = useAuthState();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<SignInFields>({});
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const sessionEnded = state.status === "signedOut" && state.ended;

  async function submit() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await signIn({ email, password });
      if (result.ok) return;
      setErrors(result.fields);
      setNotice(result.message);
      // A short form: focus goes to the first field that needs attention (DESIGN §9.3).
      if (result.fields.email) emailRef.current?.focus();
      else if (result.fields.password) passwordRef.current?.focus();
    } catch {
      // Not an API failure; the input stays so the owner can try again.
      setErrors({});
      setNotice(UNEXPECTED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.column}>
            <AppText variant="small" strong style={styles.product}>
              PLOS
            </AppText>
            {sessionEnded ? <Notice>{DEFAULT_MESSAGES.UNAUTHENTICATED}</Notice> : null}
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Sign in
              </AppText>
              {notice ? <Notice tone="danger">{notice}</Notice> : null}
              <View style={styles.fields}>
                <Field
                  ref={emailRef}
                  label="Email"
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
                  }}
                  error={errors.email}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
                <Field
                  ref={passwordRef}
                  label="Password"
                  value={password}
                  onChangeText={(value) => {
                    setPassword(value);
                    if (errors.password) {
                      setErrors((current) => ({ ...current, password: undefined }));
                    }
                  }}
                  error={errors.password}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={submit}
                />
              </View>
              <Button label="Sign in" fill loading={busy} onPress={submit} />
            </Card>
            <Pressable
              accessibilityRole="link"
              accessibilityHint="Opens the PLOS website"
              hitSlop={space[3]}
              style={styles.forgot}
              onPress={() => {
                // If no browser can open it, there is nothing useful to show: the link stays.
                void Linking.openURL(`${build.apiUrl.replace(/\/$/, "")}/forgot`).catch(
                  () => undefined,
                );
              }}
            >
              <AppText variant="small" tone="inkMuted" style={styles.forgotText}>
                Forgot password?
              </AppText>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[4],
    paddingVertical: space[6],
  },
  column: { width: "100%", maxWidth: size.authCardMax, gap: space[4] },
  product: { textAlign: "center" },
  fields: { gap: space[3] },
  forgot: { alignSelf: "center" },
  forgotText: { textDecorationLine: "underline" },
});
