import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { SeoMeta } from "@/lib/seo";

export default function Terms() {
  return (
    <div className="paper-shell">
      <SeoMeta
        title="Termos de compra | AODA"
        description="Condições de compra, pagamento na entrega, entregas, cancelamentos e devoluções na loja AODA."
        canonical="https://www.aoda-store.com/termos"
      />
      <SiteHeader />
      <main className="legal-page">
        <p className="eyebrow dark"><span /> Informação legal</p>
        <h1>Termos de <em>compra.</em></h1>
        <p className="legal-updated">Última atualização: 5 de dezembro de 2026</p>

        <p>
          Estes termos aplicam-se às compras feitas na loja online da AODA. Ao concluir uma encomenda, confirmas que leste e aceitas
          estas condições.
        </p>

        <h2>1. Encomendas</h2>
        <p>
          A encomenda só é considerada confirmada depois de validada a disponibilidade das peças e os dados de contacto. Se uma peça
          esgotar entretanto, entraremos em contacto para propor uma alternativa ou cancelar a linha.
        </p>

        <h2>2. Preços e pagamento</h2>
        <p>
          Os preços são apresentados em kwanzas (Kz) e incluem os impostos aplicáveis. O método disponível é o <strong>pagamento na entrega</strong>.
          Os portes são calculados e mostrados antes da confirmação da encomenda.
        </p>

        <h2>3. Entregas</h2>
        <p>
          Entregamos em Luanda e nas zonas indicadas no checkout. O prazo é estimado e pode variar com a disponibilidade das peças,
          a localização e o contacto do cliente. É importante indicar um telefone ativo e um endereço completo.
        </p>

        <h2>4. Cancelamentos e alterações</h2>
        <p>
          Podes pedir alterações ou cancelar uma encomenda antes de ela ser expedida, contactando-nos por WhatsApp ou e-mail.
          Depois da expedição, aplicam-se as regras de devolução abaixo.
        </p>

        <h2>5. Devoluções e peças com defeito</h2>
        <p>
          Se receberes uma peça com defeito, contacta-nos no prazo de 48 horas com fotografias e o número da encomenda. Vamos avaliar
          o caso e, quando aplicável, proceder à substituição ou reembolso. Peças usadas, lavadas ou danificadas após a entrega podem
          não ser elegíveis.
        </p>

        <h2>6. Stock e disponibilidade</h2>
        <p>
          O stock é atualizado regularmente, mas podem existir diferenças pontuais. A AODA reserva-se o direito de corrigir erros
          evidentes de preço ou disponibilidade e de cancelar encomendas afetadas, com comunicação ao cliente.
        </p>

        <h2>7. Conta de cliente</h2>
        <p>
          És responsável por manter as credenciais seguras e por nos informar se suspeitares de acesso não autorizado. Podemos suspender
          contas que usem a loja para fraude, abuso ou violação destes termos.
        </p>

        <h2>8. Propriedade intelectual</h2>
        <p>
          A marca AODA, os textos, fotografias, ilustrações e restantes conteúdos da loja são protegidos por direitos de propriedade
          intelectual. Não podem ser copiados ou usados comercialmente sem autorização.
        </p>

        <h2>9. Limitação de responsabilidade</h2>
        <p>
          A AODA responde pelos danos diretamente causados por incumprimento das suas obrigações, nos termos da lei aplicável.
          Não somos responsáveis por atrasos causados por força maior, dados incorretos fornecidos pelo cliente ou indisponibilidade
          temporária de serviços externos.
        </p>

        <h2>10. Lei aplicável e contacto</h2>
        <p>
          Estes termos regem-se pela lei angolana. Para questões sobre uma encomenda, contacta-nos por email para{" "}
          <a href="mailto:aoda.g@outlook.pt">aoda.g@outlook.pt</a> ou por telefone/WhatsApp para{" "}
          <a href="tel:+244956308694">+244 956 308 694</a>.
        </p>
        <p>
          <strong>Fornecedor:</strong> AODA (nome comercial). Identificação legal completa (entidade/NIF e endereço legal)
          deve ser confirmada e publicada pelo responsável da loja antes do lançamento público em produção.
        </p>

        <p className="legal-note">
          Consulta também a <Link href="/privacidade">política de privacidade</Link>.
        </p>
      </main>
    </div>
  );
}
