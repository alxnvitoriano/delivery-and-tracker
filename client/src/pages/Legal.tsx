import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PLATFORM_FEE, formatPrice } from '../utils/pricing'

// Política de Privacidade (/privacidade) e Termos de Uso (/termos).
//
// LEGAL tem os dados de quem responde pela plataforma. Peça a um advogado para
// revisar os textos. Um campo entre colchetes aparece destacado na página até
// ser preenchido.
//
// Mudou o texto? Atualize updatedAt e o TERMS_VERSION do servidor
// (server/src/services/UserService.ts): o aceite guardado no cadastro diz qual
// versão a pessoa aceitou.
const LEGAL = {
    // quem responde pela plataforma (controlador dos dados, na LGPD)
    controller: 'Alan Pereira Vitoriano',
    document: 'CPF 090.701.315-52',
    address: 'Rua Santa Catarina, Mucuri/BA',
    // canal para pedidos sobre dados pessoais (encarregado, na LGPD)
    email: 'alxnvtn@gmail.com',
    updatedAt: '29 de dezembro de 2026',
}

// trecho a preencher: destacado até alguém trocar o texto
function Fill({ children }: { children: string }) {
    return children.includes('[') ? (
        <mark className="rounded bg-yellow-100 px-1 text-yellow-900">
            {children}
        </mark>
    ) : (
        <>{children}</>
    )
}

function LegalPage({
    title,
    intro,
    children,
}: {
    title: string
    intro: ReactNode
    children: ReactNode
}) {
    // os links ficam no rodapé: sem isto a página abriria já rolada até o fim. Com
    // chaves, para não devolver nada: no Chrome novo, scrollTo devolve uma Promise
    useEffect(() => {
        window.scrollTo(0, 0)
    }, [])

    return (
        <div className="bg-app-cream min-h-screen pb-20">
            <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
                <h1 className="text-app-green text-3xl font-semibold">
                    {title}
                </h1>
                <p className="text-app-text-light mt-1 text-sm">
                    Última atualização: {LEGAL.updatedAt}
                </p>
                <div className="mt-6 space-y-8 rounded-2xl bg-white p-6 text-sm leading-relaxed text-zinc-700 sm:p-8">
                    <div className="space-y-3">{intro}</div>
                    {children}
                </div>
            </article>
        </div>
    )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="space-y-3">
            <h2 className="text-app-green text-lg font-semibold">{title}</h2>
            {children}
        </section>
    )
}

function List({ children }: { children: ReactNode }) {
    return <ul className="list-disc space-y-1.5 pl-5">{children}</ul>
}

const Contact = () => (
    <>
        <Fill>{LEGAL.controller}</Fill>, <Fill>{LEGAL.document}</Fill>,{' '}
        <Fill>{LEGAL.address}</Fill>. E-mail: <Fill>{LEGAL.email}</Fill>
    </>
)

export function PrivacyPage() {
    return (
        <LegalPage
            title="Política de Privacidade"
            intro={
                <>
                    <p>
                        Esta política explica quais dados pessoais o MucuriFood
                        usa, para quê, com quem compartilha e como você exerce
                        os seus direitos, conforme a Lei Geral de Proteção de
                        Dados (Lei 13.709/2018, a LGPD).
                    </p>
                    <p>
                        O MucuriFood é uma vitrine que liga clientes às
                        lanchonetes e restaurantes de Mucuri. Quem responde
                        pelos dados da plataforma é: <Contact />.
                    </p>
                </>
            }
        >
            <Section title="1. Quais dados usamos">
                <List>
                    <li>
                        <strong>Conta:</strong> nome, e-mail e telefone. A senha
                        é guardada cifrada: ninguém, nem a equipe, consegue
                        lê-la.
                    </li>
                    <li>
                        <strong>Endereços de entrega:</strong> rua, número,
                        complemento, cidade, CEP e o ponto marcado no mapa.
                    </li>
                    <li>
                        <strong>Pedidos:</strong> loja, itens, valores, forma de
                        pagamento, troco, as etapas do pedido e o código de
                        entrega.
                    </li>
                    <li>
                        <strong>Avaliações:</strong> a nota e o comentário que
                        você escolhe dar aos produtos que recebeu. Eles aparecem
                        para todos na página do produto, com o seu primeiro nome
                        e a inicial do sobrenome.
                    </li>
                    <li>
                        <strong>Pagamento online (Pix ou cartão):</strong> feito
                        no Mercado Pago, que recebe o seu nome, o seu e-mail e,
                        no cartão, o CPF do titular. Não recebemos nem guardamos
                        o número do cartão; guardamos só a identificação e a
                        situação do pagamento.
                    </li>
                    <li>
                        <strong>Entregadores:</strong> o CPF, o tipo de veículo
                        e, para veículo com motor, o número da CNH e a placa,
                        que a loja confere antes de aprovar o cadastro. Também a
                        localização do celular enquanto o pedido está "saiu para
                        entrega", para o cliente acompanhar no mapa. Ela é
                        apagada a cada mudança de etapa do pedido.
                    </li>
                    <li>
                        <strong>Lojas:</strong> nome, telefone e endereço da
                        loja e os dados de quem a administra. Se a loja receber
                        online, também o número da conta dela no Mercado Pago e
                        a autorização para cobrar e estornar, guardada cifrada.
                    </li>
                    <li>
                        <strong>Dados técnicos:</strong> endereço IP, data e
                        hora dos acessos, registrados pela hospedagem e usados
                        para segurança (por exemplo, para bloquear tentativas
                        repetidas de senha). Podem ser guardados pelo prazo
                        exigido no Marco Civil da Internet.
                    </li>
                </List>
            </Section>

            <Section title="2. Para que usamos">
                <List>
                    <li>
                        Criar e manter a sua conta, e o login seguro (execução
                        do contrato, art. 7º, V da LGPD).
                    </li>
                    <li>
                        Levar o seu pedido até a loja, preparar, entregar e
                        avisar você por e-mail de cada etapa (execução do
                        contrato).
                    </li>
                    <li>
                        Conferir a identidade e a habilitação de quem se
                        cadastra para entregar (procedimentos anteriores ao
                        contrato e execução do contrato, art. 7º, V).
                    </li>
                    <li>
                        Processar pagamentos online e estornos (execução do
                        contrato).
                    </li>
                    <li>
                        Mostrar as avaliações dos produtos, para ajudar outros
                        clientes a escolher (legítimo interesse, art. 7º, IX).
                    </li>
                    <li>
                        Proteger as contas e evitar fraudes (legítimo interesse,
                        art. 7º, IX).
                    </li>
                    <li>
                        Cumprir obrigações legais e atender autoridades (art.
                        7º, II).
                    </li>
                </List>
                <p>
                    Não vendemos dados, não usamos os seus dados para
                    publicidade e não montamos perfil de consumo.
                </p>
            </Section>

            <Section title="3. Com quem compartilhamos">
                <List>
                    <li>
                        <strong>A loja do pedido:</strong> o seu nome, telefone,
                        endereço de entrega e os itens, para preparar e
                        entregar. O seu e-mail não aparece no painel da loja; no
                        pagamento online, a cobrança é feita na conta do Mercado
                        Pago dela, que pode mostrar os dados de quem pagou.
                    </li>
                    <li>
                        <strong>O entregador do pedido:</strong> nome, telefone
                        e endereço de entrega.
                    </li>
                    <li>
                        <strong>Os dados do entregador:</strong> a loja
                        escolhida no cadastro vê o contato, o veículo, o CPF, a
                        CNH e a placa. O cliente do pedido vê só o nome, o
                        telefone e o tipo de veículo.
                    </li>
                    <li>
                        <strong>Serviços que fazem o app funcionar:</strong>{' '}
                        Vercel (hospedagem), Neon (banco de dados), Brevo (envio
                        de e-mails), Mercado Pago (pagamentos online), ViaCEP
                        (busca de CEP), Photon/Komoot (busca de endereços), OSRM
                        (cálculo de rotas), OpenStreetMap (mapas) e Google Fonts
                        (letras do site). Alguns ficam fora do Brasil; usamos só
                        serviços com garantias de proteção de dados (art. 33 da
                        LGPD).
                    </li>
                    <li>
                        <strong>Autoridades:</strong> quando a lei ou uma ordem
                        judicial exigir.
                    </li>
                </List>
            </Section>

            <Section title="4. Cookies e dados guardados no navegador">
                <p>
                    Usamos só o necessário para o site funcionar, sem cookies de
                    publicidade ou de estatística:
                </p>
                <List>
                    <li>
                        um cookie de sessão, protegido (httpOnly), que mantém
                        você conectado por até 7 dias;
                    </li>
                    <li>
                        no próprio navegador: o carrinho, um aviso de que há
                        sessão aberta e as preferências do painel da loja (loja
                        escolhida e som do aviso de pedido).
                    </li>
                </List>
            </Section>

            <Section title="5. Por quanto tempo guardamos">
                <List>
                    <li>Os dados da conta, enquanto ela existir.</li>
                    <li>
                        Ao excluir a conta, apagamos na hora o nome, o e-mail, o
                        telefone, os endereços, os comentários das avaliações e
                        as sessões. Os pedidos ficam, sem esses dados, como
                        registro de venda da loja, e as notas continuam na média
                        dos produtos, sem o seu nome.
                    </li>
                    <li>
                        Links de nova senha valem por 30 minutos e uma única
                        vez.
                    </li>
                </List>
            </Section>

            <Section title="6. Os seus direitos">
                <p>Pela LGPD (art. 18), você pode:</p>
                <List>
                    <li>
                        saber quais dados temos e receber uma cópia: use{' '}
                        <strong>Baixar meus dados</strong> em{' '}
                        <Link
                            to="/account"
                            className="text-app-green underline"
                        >
                            Minha conta
                        </Link>{' '}
                        (arquivo que também serve para levar a outro serviço);
                    </li>
                    <li>
                        corrigir nome e telefone (e, para entregadores, o
                        veículo e os documentos), em Minha conta;
                    </li>
                    <li>
                        excluir a conta, em <strong>Excluir minha conta</strong>
                        ;
                    </li>
                    <li>
                        saber com quem os dados são compartilhados (item 3) e
                        fazer qualquer outro pedido pelo e-mail{' '}
                        <Fill>{LEGAL.email}</Fill>;
                    </li>
                    <li>
                        reclamar na Autoridade Nacional de Proteção de Dados
                        (ANPD).
                    </li>
                </List>
                <p>
                    Contas de loja e de entregador são excluídas a pedido, pelo
                    mesmo e-mail.
                </p>
            </Section>

            <Section title="7. Segurança">
                <p>
                    O site usa conexão cifrada (HTTPS), senhas cifradas, sessões
                    que expiram e bloqueio após tentativas erradas de senha. Se
                    acontecer um incidente que possa prejudicar você, avisamos
                    você e a ANPD.
                </p>
            </Section>

            <Section title="8. Idade">
                <p>
                    O cadastro é para maiores de 18 anos. Menores só podem usar
                    o app com a autorização de um responsável.
                </p>
            </Section>

            <Section title="9. Mudanças nesta política">
                <p>
                    Se a política mudar, a data no topo muda e avisamos no site.
                    Veja também os{' '}
                    <Link
                        to="/termos"
                        className="text-app-green underline"
                    >
                        Termos de Uso
                    </Link>
                    .
                </p>
            </Section>
        </LegalPage>
    )
}

export function TermsPage() {
    return (
        <LegalPage
            title="Termos de Uso"
            intro={
                <p>
                    Estes termos são as regras para usar o MucuriFood, a vitrine
                    das lanchonetes e restaurantes de Mucuri. Ao criar uma
                    conta, você concorda com eles e com a{' '}
                    <Link
                        to="/privacidade"
                        className="text-app-green underline"
                    >
                        Política de Privacidade
                    </Link>
                    . A plataforma é mantida por: <Contact />.
                </p>
            }
        >
            <Section title="1. O que é o MucuriFood">
                <p>
                    O MucuriFood mostra o cardápio das lojas da cidade, recebe
                    os pedidos e acompanha a entrega. Cada loja prepara, vende e
                    entrega os próprios produtos e responde por eles: qualidade,
                    higiene, preço, nota fiscal e entrega. Quando a loja é a
                    própria MucuriFood, a plataforma responde também como loja.
                </p>
            </Section>

            <Section title="2. Sua conta">
                <List>
                    <li>
                        Use dados verdadeiros e mantenha o telefone atualizado:
                        é por ele que a loja e o entregador falam com você.
                    </li>
                    <li>
                        A senha é pessoal. Se desconfiar que alguém a conhece,
                        troque em Minha conta.
                    </li>
                    <li>
                        O cadastro é para maiores de 18 anos ou menores com
                        autorização de um responsável.
                    </li>
                    <li>
                        Você pode excluir a conta quando quiser, em Minha conta.
                    </li>
                </List>
            </Section>

            <Section title="3. Pedidos, preços e entrega">
                <List>
                    <li>
                        Preço, taxa de entrega, pedido mínimo e horário são
                        definidos por cada loja e aparecem antes de você
                        confirmar o pedido.
                    </li>
                    <li>Cada pedido é de uma loja só.</li>
                    <li>
                        A loja pode recusar ou cancelar um pedido (por exemplo,
                        por falta de um item ou se fechar), sempre com o motivo.
                    </li>
                    <li>
                        Você recebe um código de entrega: informe ao entregador
                        só quando o pedido chegar às suas mãos.
                    </li>
                </List>
            </Section>

            <Section title="4. Pagamento">
                <List>
                    <li>
                        No pagamento na entrega (dinheiro ou cartão na
                        maquininha), você paga direto à loja, na entrega.
                    </li>
                    <li>
                        O pagamento online (Pix ou cartão), quando disponível, é
                        feito no Mercado Pago, na conta da própria loja. O
                        pedido só vai para a loja depois que o pagamento é
                        aprovado.
                    </li>
                    <li>
                        Cada pedido tem uma taxa de serviço fixa de{' '}
                        {formatPrice(PLATFORM_FEE)}, que é do MucuriFood. Ela
                        aparece separada, e já somada ao total, antes de você
                        confirmar o pedido. O valor dos produtos e da entrega é
                        da loja.
                    </li>
                </List>
            </Section>

            <Section title="5. Cancelamento, estorno e avaliações">
                <List>
                    <li>
                        Você pode cancelar o pedido no app até a loja passar o
                        pedido para um entregador.
                    </li>
                    <li>
                        Pedido pago online e cancelado tem o valor total
                        devolvido, com a taxa de serviço, pelo Mercado Pago, na
                        mesma forma de pagamento.
                    </li>
                    <li>
                        Problema com o pedido entregue? Fale primeiro com a loja
                        (o telefone está na página do pedido). Os seus direitos
                        do Código de Defesa do Consumidor continuam valendo.
                    </li>
                    <li>
                        Só quem recebeu o produto pode avaliá-lo. A loja pode
                        responder, mas não apagar a avaliação. A plataforma pode
                        ocultar avaliações com ofensas, dados pessoais ou
                        conteúdo ilegal.
                    </li>
                </List>
            </Section>

            <Section title="6. Para as lojas">
                <List>
                    <li>
                        A loja se inscreve e só aparece na vitrine depois da
                        aprovação da plataforma.
                    </li>
                    <li>
                        A loja mantém o cardápio, os preços, o horário e o
                        endereço corretos, cumpre as regras sanitárias e fiscais
                        e trata os dados dos clientes só para preparar e
                        entregar os pedidos.
                    </li>
                    <li>
                        O entregador se cadastra para uma loja, e ela confere os
                        documentos dele antes de aprovar. A loja usa esses dados
                        só para isso. O pagamento das entregas é combinado entre
                        a loja e o entregador, fora do app.
                    </li>
                    <li>
                        Nesta fase, o MucuriFood não cobra comissão das lojas.
                        Se isso mudar, as lojas serão avisadas antes.
                    </li>
                    <li>
                        A taxa de serviço de cada pedido entregue é do
                        MucuriFood. No pagamento na entrega, a loja recebe a
                        taxa junto com o total e a repassa ao MucuriFood. As
                        lojas serão avisadas antes do primeiro repasse.
                    </li>
                    <li>
                        Para receber online, a loja conecta a própria conta do
                        Mercado Pago. O Mercado Pago separa cada pagamento na
                        hora: a taxa de serviço vai para o MucuriFood e o resto
                        cai na conta da loja, já sem a tarifa do Mercado Pago,
                        que é paga pela loja. Os prazos e as tarifas são os do
                        Mercado Pago.
                    </li>
                    <li>
                        No estorno de um pedido pago online, cada conta devolve
                        a parte que recebeu. A loja mantém saldo no Mercado Pago
                        para isso.
                    </li>
                    <li>
                        A plataforma pode suspender uma loja que descumpra estes
                        termos, informando o motivo.
                    </li>
                </List>
            </Section>

            <Section title="7. O que não é permitido">
                <List>
                    <li>
                        fazer pedidos falsos ou usar dados ou documentos de
                        outra pessoa;
                    </li>
                    <li>
                        tentar acessar contas, dados ou partes do sistema que
                        não são suas;
                    </li>
                    <li>
                        usar o app para qualquer coisa ilegal ou que prejudique
                        clientes, lojas ou entregadores.
                    </li>
                </List>
                <p>Quem descumprir pode ter a conta desativada.</p>
            </Section>

            <Section title="8. Disponibilidade">
                <p>
                    Trabalhamos para o app ficar no ar o tempo todo, mas ele
                    pode passar por manutenção ou falhas de serviços de
                    terceiros (internet, pagamento, mapas).
                </p>
            </Section>

            <Section title="9. Mudanças e foro">
                <p>
                    Se estes termos mudarem, a data no topo muda e avisamos no
                    site. Vale a lei brasileira. Fica eleito o foro da comarca
                    de Mucuri/BA, sem prejuízo do direito do consumidor de
                    entrar com ação no foro do próprio domicílio.
                </p>
                <p>
                    Dúvidas: <Fill>{LEGAL.email}</Fill>.
                </p>
            </Section>
        </LegalPage>
    )
}
