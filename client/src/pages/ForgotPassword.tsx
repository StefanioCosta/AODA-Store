import { ArrowLeft, ArrowRight, Mail } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { SiteHeader } from "@/components/SiteHeader";
import { trpc } from "@/lib/trpc";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const mutation = trpc.auth.requestPasswordReset.useMutation();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await mutation.mutateAsync({ email: email.trim() });
      setSent(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o pedido. Tenta novamente.");
    }
  };

  return (
    <div className="paper-shell">
      <SiteHeader />
      <main className="recovery-main">
        <section className="recovery-card">
          <p className="eyebrow dark"><span /> Conta AODA</p>
          {sent ? (
            <>
              <h1>Verifica o <em>teu email.</em></h1>
              <p className="recovery-copy">
                Se existir uma conta associada a <strong>{email.trim()}</strong>, enviamos um link para escolher uma nova palavra-passe.
                O link é válido durante 30 minutos.
              </p>
              <p className="recovery-hint">Não recebeste? Verifica a pasta de spam ou tenta novamente dentro de alguns minutos.</p>
              <div className="recovery-actions">
                <Link href="/login" className="button button-dark">Voltar ao login <ArrowRight size={17} /></Link>
              </div>
            </>
          ) : (
            <>
              <h1>Esqueceste-te da <em>palavra-passe?</em></h1>
              <p className="recovery-copy">
                Indica o e-mail da tua conta. Enviamos um link seguro para escolheres uma nova palavra-passe.
              </p>
              <form onSubmit={submit}>
                <label>
                  E-mail
                  <div className="input-icon">
                    <Mail size={17} />
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="o-teu-email@exemplo.com"
                      autoComplete="email"
                      required
                    />
                  </div>
                </label>
                <button disabled={mutation.isPending} className="button button-dark auth-submit" type="submit">
                  {mutation.isPending ? "A enviar…" : "Enviar link de recuperação"}
                  <ArrowRight size={18} />
                </button>
              </form>
              <div className="recovery-actions">
                <Link href="/login" className="text-link"><ArrowLeft size={15} /> Voltar ao login</Link>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
