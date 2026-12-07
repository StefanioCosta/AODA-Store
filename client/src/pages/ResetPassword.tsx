import { ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { SiteHeader } from "@/components/SiteHeader";
import { trpc } from "@/lib/trpc";

function readToken() {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
}

export default function ResetPassword() {
  const [token] = useState(readToken);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [done, setDone] = useState(false);
  const mutation = trpc.auth.resetPassword.useMutation();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      toast.error("A palavra-passe deve ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      toast.error("As palavras-passe não coincidem.");
      return;
    }
    try {
      await mutation.mutateAsync({ token, password });
      setDone(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar a palavra-passe. Tenta novamente.");
    }
  };

  return (
    <div className="paper-shell">
      <SiteHeader />
      <main className="recovery-main">
        <section className="recovery-card">
          <p className="eyebrow dark"><span /> Conta AODA</p>
          {!token ? (
            <>
              <h1>Link <em>inválido.</em></h1>
              <p className="recovery-copy">Este link de recuperação está incompleto. Pede um novo link para continuares.</p>
              <div className="recovery-actions">
                <Link href="/forgot-password" className="button button-dark">Pedir novo link <ArrowRight size={17} /></Link>
              </div>
            </>
          ) : done ? (
            <>
              <h1>Palavra-passe <em>atualizada.</em></h1>
              <p className="recovery-copy">A tua palavra-passe foi alterada e todas as sessões antigas foram terminadas.</p>
              <div className="recovery-actions">
                <Link href="/login" className="button button-dark">Entrar na conta <ArrowRight size={17} /></Link>
              </div>
            </>
          ) : (
            <>
              <h1>Escolhe uma nova <em>palavra-passe.</em></h1>
              <p className="recovery-copy">Usa pelo menos 8 caracteres. Por segurança, todas as sessões antigas serão terminadas.</p>
              <form onSubmit={submit}>
                <label>
                  Nova palavra-passe
                  <div className="input-icon">
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                    <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>
                <label>
                  Confirmar palavra-passe
                  <div className="input-icon">
                    <LockKeyhole size={17} />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      placeholder="Repete a palavra-passe"
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </label>
                <button disabled={mutation.isPending} className="button button-dark auth-submit" type="submit">
                  {mutation.isPending ? "A guardar…" : "Guardar nova palavra-passe"}
                  <ArrowRight size={18} />
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
