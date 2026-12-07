import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { aodaAsset } from "@/lib/assets";
import { getSafeReturnTo } from "@/lib/authRedirect";
import { trpc } from "@/lib/trpc";

type Mode = "login" | "register";

function currentReturnTo() {
  return getSafeReturnTo(new URLSearchParams(window.location.search).get("next"));
}

export default function Auth() {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const utils = trpc.useUtils();
  const loginMutation = trpc.auth.login.useMutation();
  const registerMutation = trpc.auth.register.useMutation();
  const loading = loginMutation.isPending || registerMutation.isPending;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === "register" && password.length < 8) {
      toast.error("A palavra-passe deve ter pelo menos 8 caracteres.");
      return;
    }

    try {
      if (mode === "login") {
        await loginMutation.mutateAsync({ email: email.trim(), password });
        await utils.auth.me.invalidate();
        toast.success("Sessão iniciada. Bem-vindo de volta à AODA.");
        window.location.href = currentReturnTo() || "/";
        return;
      }

      if (!acceptedTerms) {
        toast.error("Precisas de aceitar os termos e a política de privacidade para criar conta.");
        return;
      }
      await registerMutation.mutateAsync({
        name: name.trim(),
        email: email.trim(),
        password,
        acceptedTerms: true,
      });
      await utils.auth.me.invalidate();
      toast.success("Conta criada. A tua coleção começa agora.");
      window.location.href = currentReturnTo() || "/";
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : mode === "login"
            ? "Não foi possível iniciar sessão. Tenta novamente."
            : "Não foi possível criar a conta. Tenta novamente.",
      );
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-visual">
        <img src={aodaAsset("modelLogin")} alt="Modelo AODA com t-shirt branca" />
        <div className="auth-visual-gradient" />
        <Link href="/" className="auth-brand">
          <img className="brand-wordmark-image" src={aodaAsset("wordmark")} alt="AODA" />
        </Link>
        <div className="auth-manifest">
          <p><Sparkles size={15} /> A tua conta AODA</p>
          <h1>Peças para o teu ritmo.<br />Um espaço só teu.</h1>
          <span>01 / 02</span>
        </div>
        <div className="auth-mini-card">
          <img src={aodaAsset("characterLogin")} alt="" />
          <span>Objetos com presença</span>
        </div>
      </div>
      <section className="auth-panel">
        <div className="auth-mobile-brand">
          <Link href="/" className="brand-lockup">
            <img src={aodaAsset("favicon")} alt="" />
            <img className="brand-wordmark-image brand-wordmark-light" src={aodaAsset("wordmark")} alt="AODA" />
          </Link>
        </div>
        <div className="auth-form-wrap">
          <div className="auth-kicker">{mode === "login" ? "Bom regresso" : "Entra no universo AODA"}</div>
          <h2>
            {mode === "login" ? (<>A tua coleção<br /><em>começa aqui.</em></>) : (<>Cria o teu<br /><em>espaço AODA.</em></>)}
          </h2>
          <p className="auth-subtitle">
            {mode === "login"
              ? "Entra para guardar peças, acompanhar encomendas e viver a coleção com calma."
              : "Regista-te para acompanhar encomendas, guardar favoritos e receber novidades do estúdio."}
          </p>

          <div className="auth-switch" role="tablist" aria-label="Acesso à conta AODA">
            <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Entrar</button>
            <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>Criar conta</button>
          </div>

          <form onSubmit={submit}>
            {mode === "register" && (
              <label>
                Nome completo
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Como te devemos chamar?" autoComplete="name" required />
              </label>
            )}
            <label>
              E-mail
              <div className="input-icon">
                <Mail size={17} />
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="o-teu-email@exemplo.com" autoComplete="email" required />
              </div>
            </label>
            <label>
              Palavra-passe
              <div className="input-icon">
                <LockKeyhole size={17} />
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type={showPassword ? "text" : "password"}
                  placeholder={mode === "register" ? "Mínimo 8 caracteres" : "A tua palavra-passe"}
                  minLength={mode === "register" ? 8 : undefined}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  required
                />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            {mode === "login" && <Link href="/forgot-password" className="forgot">Esqueci-me da palavra-passe</Link>}
            {mode === "register" && (
              <label className="terms-check auth-terms">
                <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} required />
                <span>Li e aceito os <Link href="/termos">termos de compra</Link> e a <Link href="/privacidade">política de privacidade</Link>.</span>
              </label>
            )}
            <button disabled={loading} className="button button-dark auth-submit" type="submit">
              {loading ? "A processar…" : mode === "login" ? "Entrar na minha conta" : "Criar a minha conta"}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="auth-legal">Ao continuares, aceitas os <Link href="/termos">termos de compra</Link> e a <Link href="/privacidade">política de privacidade</Link>.</p>
        </div>
      </section>
    </main>
  );
}
