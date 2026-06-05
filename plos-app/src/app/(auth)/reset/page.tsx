/**
 * /reset is no longer used. The password-reset flow is now inline on /forgot.
 * This redirect ensures any old bookmarked /reset links degrade gracefully.
 */
import { redirect } from "next/navigation";

export default function ResetPasswordPage() {
  redirect("/forgot");
}
