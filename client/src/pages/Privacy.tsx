import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { SeoMeta } from "@/lib/seo";

export default function Privacy() {
  return (
    <div className="paper-shell">
      <SeoMeta
        title="Política de privacidade | AODA"
        description="Como a AODA recolhe, usa, guarda e protege os dados pessoais de clientes e visitantes."
        canonical="https://www.aoda-store.com/privacidade"
      />
      <SiteHeader />
      <main className="legal-page">
        <p className="eyebrow dark"><span /> Informação legal</p>
        <h1>Política de <em>privacidade.</em></h1>
        <p className="legal-updated">Última atualização: 5 de dezembro de 2026</p>

        <p>
          A AODA trata dados pessoais para vender e entregar peças, gerir contas de cliente e manter a loja a funcionar.
          Esta política explica que dados recolhemos, para quê, durante quanto tempo e que direitos tens, em conformidade
          com a Lei n.º 22/11, de 17 de Junho (Proteção de Dados Pessoais de Angola) e boas práticas aplicáveis.
        </p>

        <h2>1. Quem é responsável</h2>
        <p>
          O responsável pelo tratamento é a AODA (nome comercial). Para questões sobre privacidade, contacta-nos por email para{" "}
          <a href="mailto:aoda.g@outlook.pt">aoda.g@outlook.pt</a> ou por telefone/WhatsApp para{" "}
          <a href="tel:+244956308694">+244 956 308 694</a>.
        </p>
        <p>
          Identificação legal completa (entidade/NIF e endereço legal) deve ser confirmada pelo responsável da loja antes do
          lançamento público em produção.
        </p>

        <h2>2. Que dados recolhemos</h2>
        <ul>
          <li><strong>Conta:</strong> nome, e-mail e palavra-passe protegida por hash.</li>
          <li><strong>Encomendas:</strong> nome, e-mail, telefone, endereço, província, município, peças, tamanhos, cores e valores.</li>
          <li><strong>Comunicações:</strong> mensagens que nos envias por e-mail, WhatsApp ou redes sociais.</li>
          <li><strong>Utilização:</strong> registos técnicos de acesso (data, endereço IP, pedido e estado da resposta) necessários para segurança e diagnóstico.</li>
          <li><strong>Preferências locais:</strong> carrinho e favoritos guardados no teu navegador.</li>
        </ul>

        <h2>3. Para que usamos os dados</h2>
        <ul>
          <li>Criar e gerir a tua conta e autenticar sessões.</li>
          <li>Processar, confirmar e entregar encomendas com pagamento na entrega.</li>
          <li>Responder a pedidos de apoio e enviar atualizações sobre encomendas.</li>
          <li>Prevenir fraude, abuso e acessos não autorizados.</li>
          <li>Cumprir obrigações legais e contabilísticas aplicáveis.</li>
        </ul>

        <h2>4. Fundamentos do tratamento</h2>
        <p>
          Tratamos dados necessários para executar o contrato de compra e venda (ex.: encomenda e entrega), para cumprir obrigações
          legais aplicáveis e, quando aplicável, com base no interesse legítimo da AODA em manter a loja segura e prevenir fraude/abuso.
          Quando for necessário consentimento (por exemplo, comunicações de marketing, que atualmente não são recolhidas), este será pedido de forma clara.
        </p>

        <h2>5. Com quem partilhamos</h2>
        <p>
          Não vendemos dados pessoais. Podemos partilhar apenas o necessário com prestadores que nos ajudam a operar a loja,
          como alojamento (Render), envio de e-mail transacional (Resend), notificações por WhatsApp (Twilio) e serviços de entrega.
          Estes prestadores tratam os dados por nossa conta e conforme as suas próprias obrigações de segurança.
        </p>

        <h2>6. Transferências internacionais</h2>
        <p>
          Alguns prestadores podem tratar dados fora de Angola. Nesses casos, procuramos utilizar fornecedores com garantias
          adequadas de segurança e limitar o tratamento ao necessário para o serviço.
        </p>

        <h2>7. Durante quanto tempo guardamos</h2>
        <ul>
          <li>Dados de conta: enquanto a conta existir ou até pedires a eliminação (salvo obrigações legais).</li>
          <li>Dados de encomendas: pelo período exigido por lei e para defesa de direitos/garantias (período a definir pelo responsável legal/contabilístico).</li>
          <li>Tokens de recuperação de palavra-passe: 30 minutos, de uso único, sendo invalidados após uso ou expiração.</li>
          <li>Registos técnicos de segurança: por período limitado (recomendado 30–90 dias), conforme necessidade operacional.</li>
          <li>Backups: retenção limitada e controlada; cópias antigas são removidas segundo o runbook operacional.</li>
        </ul>

        <h2>8. Cookies e armazenamento local</h2>
        <p>
          Usamos um cookie estritamente necessário para manter a sessão iniciada e armazenamento local para guardar o carrinho,
          favoritos e tema. Não usamos cookies publicitários. Podes limpar estes dados no navegador, mas algumas funcionalidades
          deixam de funcionar até voltares a iniciar sessão.
        </p>

        <h2>9. Segurança</h2>
        <p>
          Aplicamos medidas técnicas e organizativas como hashing de palavras-passe, cookies HttpOnly, sessões revogáveis,
          validação de dados, limitação de tentativas e acesso restrito à base de dados. Nenhum sistema é totalmente imune a risco;
          se detetarmos um incidente relevante, tomaremos as medidas adequadas.
        </p>

        <h2>10. Os teus direitos</h2>
        <p>
          Nos termos da lei aplicável, podes pedir acesso, correção, atualização, eliminação, limitação/oposição ao tratamento
          e informação sobre o tratamento dos teus dados. Para exercer estes direitos, contacta-nos pelos canais acima.
          Responderemos dentro de um prazo razoável (objetivo interno: até 15 dias úteis, salvo complexidade) e pode ser necessário
          confirmar a tua identidade. Também podes apresentar reclamação à autoridade competente (APD - Agência de Proteção de Dados de Angola).
        </p>

        <h2>11. Alterações</h2>
        <p>
          Podemos atualizar esta política para refletir mudanças na loja ou na lei. A data de atualização no topo indica a versão em vigor.
        </p>

        <p className="legal-note">
          Consulta também os <Link href="/termos">termos de compra</Link>.
        </p>
      </main>
    </div>
  );
}
