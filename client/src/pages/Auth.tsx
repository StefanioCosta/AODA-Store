import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { aodaAsset } from "@/lib/assets";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { getSafeReturnTo } from "@/lib/authRedirect";

type Mode = "login" | "register";

function currentReturnTo() {
  return getSafeReturnTo(new URLSearchParams(window.location.search).get("next"));
}

function friendlyError(error: unknown, mode: Mode) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("invalid login credentials")) return "E-mail ou palavra-passe incorretos.";
  if (message.includes("email not confirmed")) return "Confirma o teu e-mail antes de entrares.";
  if (message.includes("already registered") || message.includes("user already")) return "Se este e-mail já tiver conta, enviamos instruções para entrar.";
  if (message.includes("password")) return "A palavra-passe não cumpre os requisitos mínimos.";
  if (message.includes("rate limit") || message.includes("too many")) return "Demasiadas tentativas. Espera um momento e tenta novamente.";
  return mode === "login"
    ? "Não foi possível iniciar sessão. Tenta novamente."
    : "Não foi possível criar a conta. Tenta novamente.";
}

export default function Auth() {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);

  useEffect(() => {
    if (!supabaseConfigured || !supabase) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("error_description")) {
      toast.error("O link de acesso expirou ou é inválido. Pede um novo.");
    }
    if (params.get("type") === "recovery" || window.location.hash.includes("type=recovery")) {
      setRecovery(true);
    }

    const cleanUp = window.setTimeout(() => {
      const cleaned = new URL(window.location.href);
      ["type", "error", "error_description"].forEach((key) => cleaned.searchParams.delete(key));
      window.history.replaceState(null, "", `${cleaned.pathname}${cleaned.search}`);
    }, 2000);

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecovery(true);
        setMode("login");
      }
    });

    return () => {
      window.clearTimeout(cleanUp);
      data.subscription.unsubscribe();
    };
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setConfirmationSent(false);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabaseConfigured || !supabase) {
      toast.info("Configura VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ligar a autenticação.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      toast.error("A palavra-passe deve ter pelo menos 8 caracteres.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        toast.success("Sessão iniciada. Bem-vindo de volta à AODA.");
        window.location.href = currentReturnTo() || "/";
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { name: name.trim() },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });
      if (error) throw error;
      setMode("login");
      setName("");
      setPassword("");
      if (!data.session) {
        setConfirmationSent(true);
        toast.success("Conta criada. Confirma o teu e-mail para entrares.");
      } else {
        toast.success("Conta criada. A tua coleção começa agora.");
        window.location.href = currentReturnTo() || "/";
      }
    } catch (error) {
      toast.error(friendlyError(error, mode));
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    if (!supabase || !email.trim()) {
      toast.message("Indica o teu e-mail para receberes o reset.");
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) toast.error("Não foi possível enviar o e-mail de reposição. Tenta novamente.");
    else toast.success("Se a conta existir, recebes um e-mail com as instruções.");
  };

  const updatePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || password.length < 8) {
      toast.error("A nova palavra-passe deve ter pelo menos 8 caracteres.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setRecovery(false);
      setPassword("");
      toast.success("Palavra-passe atualizada. Já podes entrar.");
      window.location.href = currentReturnTo() || "/account";
    } catch {
      toast.error("Não foi possível guardar a nova palavra-passe. O link pode ter expirado.");
    } finally {
      setLoading(false);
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
          <div className="auth-kicker">{recovery ? "Recuperar acesso" : mode === "login" ? "Bom regresso" : "Entra no universo AODA"}</div>
          <h2>
            {recovery ? (<>Escolhe uma nova<br /><em>palavra-passe.</em></>) : mode === "login" ? (<>A tua coleção<br /><em>começa aqui.</em></>) : (<>Cria o teu<br /><em>espaço AODA.</em></>)}
          </h2>
          <p className="auth-subtitle">
            {recovery
              ? "Usa pelo menos 8 caracteres e guarda a nova palavra-passe num local seguro."
              : mode === "login"
                ? "Entra para guardar peças, acompanhar encomendas e viver a coleção com calma."
                : "Regista-te para acompanhar encomendas, guardar favoritos e receber novidades do estúdio."}
          </p>

          {!recovery && (
            <div className="auth-switch" role="tablist" aria-label="Acesso à conta AODA">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Entrar</button>
              <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => switchMode("register")}>Criar conta</button>
            </div>
          )}

          {confirmationSent && <p role="status" className="auth-subtitle">Verifica a tua caixa de correio e confirma o e-mail antes de entrares.</p>}

          <form onSubmit={recovery ? updatePassword : submit}>
            {mode === "register" && !recovery && (
              <label>
                Nome completo
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Como te devemos chamar?" autoComplete="name" required />
              </label>
            )}
            {!recovery && (
              <label>
                E-mail
                <div className="input-icon">
                  <Mail size={17} />
                  <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="o-teu-email@exemplo.com" autoComplete="email" required />
                </div>
              </label>
            )}
            <label>
              {recovery ? "Nova palavra-passe" : "Palavra-passe"}
              <div className="input-icon">
                <LockKeyhole size={17} />
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type={showPassword ? "text" : "password"}
                  placeholder={recovery || mode === "register" ? "Mínimo 8 caracteres" : "A tua palavra-passe"}
                  minLength={recovery || mode === "register" ? 8 : undefined}
                  autoComplete={recovery ? "new-password" : mode === "register" ? "new-password" : "current-password"}
                  required
                />
                <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar palavra-passe" : "Mostrar palavra-passe"}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            {mode === "login" && !recovery && (
              <button type="button" className="forgot" onClick={() => void resetPassword()}>Esqueceste a palavra-passe?</button>
            )}
            <button disabled={loading} className="button button-dark auth-submit" type="submit">
              {loading ? "A processar…" : recovery ? "Guardar nova palavra-passe" : mode === "login" ? "Entrar na minha conta" : "Criar a minha conta"}
              <ArrowRight size={18} />
            </button>
          </form>
          {recovery && <button type="button" className="text-link" onClick={() => { setRecovery(false); setPassword(""); }}>Voltar ao início de sessão</button>}
          <p className="auth-legal">Ao continuares, aceitas os termos da AODA e a política de privacidade.</p>
        </div>
      </section>
    </main>
  );
}
