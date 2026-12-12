"use client";

import { useActionState, useEffect, useRef } from "react";
import { signIn, type SignInState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL: SignInState = { error: null, email: "" };

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, INITIAL);
  const password = useRef<HTMLInputElement>(null);

  // After a failed attempt the email is still filled in, so the cursor
  // belongs in the field that has to be typed again.
  useEffect(() => {
    if (state.error && state.email) password.current?.focus();
  }, [state]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          name="email"
          type="email"
          defaultValue={state.email}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-password">Password</Label>
        <Input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          ref={password}
          className="h-11"
        />
      </div>
      {/* Always in the tree so a screen reader hears the message arrive. */}
      <p
        role="alert"
        className="min-h-5 text-sm text-danger wrap-anywhere"
      >
        {state.error}
      </p>
      <Button type="submit" size="lg" disabled={pending} className="h-11">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
