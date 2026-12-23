import { describe, expect, it } from "vitest";
import { applicationNotification } from "../../supabase/functions/notify-new-application/template";

describe("application emails carry only app-owned notifications", () => {
  it("cannot embed applicant text, names or offer titles", () => {
    const input = {
      note: "ATTACK_NOTE <script>steal()</script>",
      applicant_name: "ATTACK_NAME",
      title: "ATTACK_TITLE",
    };
    // Even an extra runtime argument cannot make applicant fields part of the email.
    const render = applicationNotification as (...args: unknown[]) => ReturnType<typeof applicationNotification>;
    const result = render("https://career-compass-avatar.lovable.app", input);
    const serialized = JSON.stringify(result);
    for (const marker of ["ATTACK_NOTE", "ATTACK_NAME", "ATTACK_TITLE", "<script>"]) {
      expect(serialized).not.toContain(marker);
    }
    expect(result.subject).toBe("Nová pracovní přihláška v Leslie");
    expect(result.text).toContain("/employer/dashboard");
    expect(result.html).toContain('href="https://career-compass-avatar.lovable.app/employer/dashboard"');
  });
});