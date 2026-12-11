import type { ReactNode } from 'react'
import { FileText } from 'lucide-react'
import { href, useRoute } from '../router'
import { phones, whatsapp } from '../components/ui'

// Legal pages. Drafted from what the site really does (checked in the code on 11 Dec. 2026).
// Every <Todo> is a business / legal fact the owner must confirm before the official launch;
// while one is left, it shows highlighted on the page.
const Todo = ({ children }: { children: ReactNode }) => <mark className="legal-todo">À confirmer : {children}</mark>
const UPDATED = '11 décembre 2026'
const contact = <>sur WhatsApp au {phones.map(([n, label], i) => <span key={n}>{i > 0 && ' ou '}<a href={whatsapp('Bonjour Genius Agency HT, ', n)}>{label}</a></span>)}</>

type Section = { title: string; body: ReactNode }
type Page = { title: string; intro: ReactNode; sections: Section[] }

const confidentialite: Page = {
  title: 'Politique de confidentialité',
  intro: <p>Cette politique explique quelles données Genius Agency HT collecte sur geniusagency.net, pourquoi, avec quels prestataires, et comment exercer vos droits.</p>,
  sections: [
    { title: 'Responsable du traitement', body: <p>Genius Agency HT. <Todo>raison sociale ou nom du responsable, adresse et, le cas échéant, numéro d’identification fiscale (NIF)</Todo></p> },
    { title: 'Données collectées', body: <ul>
      <li><strong>Compte :</strong> nom complet, numéro WhatsApp, adresse e-mail, mot de passe (géré et chiffré par Google Firebase Authentication : nous ne le voyons jamais), code de parrainage éventuel.</li>
      <li><strong>Vérification de l’e-mail :</strong> un code à 6 chiffres, conservé uniquement sous forme chiffrée (empreinte) pendant 15 minutes.</li>
      <li><strong>Solde, dépôts et retraits :</strong> montants, devise, moyen de paiement, référence de transaction, capture d’écran de preuve de paiement, numéro ou adresse de réception et nom du bénéficiaire, QR code facultatif.</li>
      <li><strong>Paiements MonCash automatiques :</strong> montant, numéro de transaction et numéro du payeur transmis par MonCash.</li>
      <li><strong>Commandes :</strong> service ou formation commandé, identifiants de recharge fournis (par exemple identifiant Meru, adresse ou compte de réception) et nom associé.</li>
      <li><strong>Formations :</strong> inscriptions, progression, notes personnelles, résultats aux quiz et examens, certificats délivrés, et un identifiant d’appareil pour limiter le nombre d’appareils connectés en même temps.</li>
      <li><strong>Avis clients :</strong> nom, texte et note que vous choisissez de publier (affichés seulement après validation).</li>
      <li><strong>Sécurité :</strong> journal des opérations d’administration (qui a modifié quoi et quand).</li>
    </ul> },
    { title: 'Finalités', body: <ul>
      <li>Créer et sécuriser votre compte, vérifier votre adresse e-mail.</li>
      <li>Traiter vos commandes, dépôts, retraits, recharges et inscriptions aux formations.</li>
      <li>Donner accès aux cours achetés et délivrer les certificats.</li>
      <li>Vous contacter au sujet de vos commandes (WhatsApp ou e-mail).</li>
      <li>Prévenir la fraude et les abus (limites de tentatives, journal d’administration).</li>
    </ul> },
    { title: 'Base légale', body: <p>L’exécution du service que vous demandez (compte, commandes, formations), votre consentement (avis publiés) et notre intérêt légitime à sécuriser la plateforme. <Todo>loi applicable retenue (droit haïtien) et éventuelles obligations comptables</Todo></p> },
    { title: 'Prestataires et transferts', body: <><ul>
      <li><strong>Google Firebase</strong> (Google LLC, États-Unis) : comptes, base de données, hébergement du site et serveurs (région us-central1).</li>
      <li><strong>Resend</strong> (États-Unis) : envoi de l’e-mail contenant le code de vérification.</li>
      <li><strong>Digicel MonCash</strong> (Haïti) : paiements MonCash automatiques. Vous payez sur la page sécurisée de MonCash ; nous ne voyons jamais votre code MonCash.</li>
      <li><strong>YouTube et Vimeo</strong> : lecture de certaines vidéos (version YouTube « sans cookies » utilisée).</li>
      <li><strong>WhatsApp</strong> (Meta) : échanges que vous choisissez d’avoir avec nous.</li>
    </ul><p>Nous ne vendons pas vos données et n’utilisons aucun outil publicitaire ni de mesure d’audience.</p></> },
    { title: 'Cookies et stockage local', body: <p>Le site n’utilise ni cookie publicitaire ni outil de suivi. Il enregistre dans votre navigateur uniquement ce qui est nécessaire à son fonctionnement : votre session de connexion (Firebase), le code de parrainage reçu par lien, l’identifiant d’appareil pour les cours, vos réponses d’examen en cours et la préférence « masquer le solde ». Aucun consentement n’est donc demandé.</p> },
    { title: 'Durée de conservation', body: <p>Les données du compte sont conservées tant que le compte existe. Les traces de paiements, dépôts et retraits sont conservées <Todo>durée (par exemple 5 ans pour la comptabilité)</Todo>. Le code de vérification e-mail expire après 15 minutes.</p> },
    { title: 'Sécurité', body: <p>Connexion chiffrée (HTTPS), mots de passe gérés par Firebase, règles d’accès vérifiées côté serveur : chaque client ne voit que ses propres données, les soldes ne peuvent être modifiés que par nos serveurs ou notre équipe. Genius Agency HT ne vous demandera jamais votre mot de passe ni votre code de vérification, que ce soit par WhatsApp, par téléphone ou par e-mail.</p> },
    { title: 'Vos droits', body: <p>Vous pouvez demander l’accès à vos données, leur correction ou la suppression de votre compte. Votre nom et votre téléphone se modifient directement dans « Mon compte ». Pour le reste, contactez-nous {contact}. <Todo>délai de réponse et adresse e-mail officielle de contact</Todo></p> },
    { title: 'Contact', body: <p>Pour toute question sur vos données, écrivez-nous {contact}.</p> },
  ],
}

const conditions: Page = {
  title: 'Conditions générales',
  intro: <p>Ces conditions s’appliquent à l’utilisation de geniusagency.net, à la création d’un compte et à tout achat de service, de recharge ou de formation auprès de Genius Agency HT.</p>,
  sections: [
    { title: 'Objet', body: <p>Genius Agency HT propose des services de marketing digital, de design et de création de sites, des recharges et paiements (Meru, USDT et autres services affichés), ainsi que des formations en ligne.</p> },
    { title: 'Compte client', body: <ul>
      <li>La création d’un compte est gratuite. Les informations fournies doivent être exactes.</li>
      <li>Une adresse e-mail vérifiée par code est nécessaire pour déposer, acheter ou retirer de l’argent.</li>
      <li>Vous êtes responsable de la confidentialité de votre mot de passe. Ne communiquez jamais vos codes, même à une personne se présentant comme membre de notre équipe.</li>
      <li>Genius Agency HT peut suspendre un compte en cas de fraude, d’abus ou de non-respect de ces conditions.</li>
    </ul> },
    { title: 'Services sur commande', body: <p>Les services de marketing, design et création de sites sont commandés et suivis sur WhatsApp. Le prix et le délai sont confirmés avec vous avant le début du travail. <Todo>acompte demandé, nombre de retouches inclus</Todo></p> },
    { title: 'Recharges (Meru, USDT…)', body: <ul>
      <li>Le taux, les frais et le montant reçu sont affichés avant la confirmation et calculés par nos serveurs.</li>
      <li>Vous êtes responsable de l’exactitude de l’identifiant ou de l’adresse de réception indiqué.</li>
      <li>Délai de traitement : <Todo>délai habituel (par exemple sous 24 h ouvrées)</Todo>.</li>
      <li>Une recharge envoyée vers l’identifiant que vous avez fourni ne peut pas être annulée. <Todo>règle exacte en cas d’erreur d’identifiant</Todo></li>
    </ul> },
    { title: 'Formations', body: <ul>
      <li>L’accès à une formation est ouvert après confirmation du paiement, pour un usage personnel.</li>
      <li>Le nombre d’appareils connectés en même temps peut être limité. Le partage de compte ou la diffusion des contenus est interdit et peut entraîner la suspension de l’accès.</li>
      <li>Les certificats sont délivrés selon les conditions de réussite indiquées dans chaque formation.</li>
      <li>Durée de l’accès : <Todo>accès à vie ou durée limitée</Todo>.</li>
    </ul> },
    { title: 'Prix et paiements', body: <p>Les prix sont affichés en gourdes (HTG) ou en dollars (USD). Moyens acceptés : solde du compte, MonCash automatique, et les moyens de paiement affichés sur la page de paiement (avec envoi d’une preuve). Un paiement manuel est validé après vérification par notre équipe.</p> },
    { title: 'Solde du compte (Genius Wallet)', body: <ul>
      <li>Le solde sert à payer les services et formations du site. Il ne produit pas d’intérêts et n’est pas un compte bancaire.</li>
      <li><strong>Dépôts :</strong> un dépôt MonCash automatique est crédité après confirmation par MonCash ; un dépôt manuel est crédité après vérification de la preuve. Un même paiement n’est crédité qu’une seule fois.</li>
      <li><strong>Retraits :</strong> possibles vers les moyens affichés, selon les montants minimum et maximum et les frais indiqués avant confirmation. Le montant est réservé sur votre solde dès la demande, puis envoyé par notre équipe ; une demande refusée est remboursée sur le solde.</li>
      <li>Les dépôts ou retraits peuvent être suspendus temporairement pour maintenance ou sécurité.</li>
      <li>Délai de traitement des retraits : <Todo>délai habituel</Todo>.</li>
    </ul> },
    { title: 'Remboursements et annulations', body: <p><Todo>politique de remboursement : formations (avant / après ouverture des cours), services en cours, recharges, dépôts envoyés par erreur</Todo></p> },
    { title: 'Programme d’affiliation', body: <p>Les agents affiliés reçoivent un lien de parrainage. Les taux de commission affichés sont indicatifs : le versement des commissions n’est pas encore actif. <Todo>conditions de versement lorsque les commissions seront activées</Todo></p> },
    { title: 'Responsabilité', body: <p>Genius Agency HT met tout en œuvre pour assurer la disponibilité du site et la bonne exécution des commandes, mais ne peut être tenue responsable des interruptions des services de tiers (MonCash, Meru, réseaux sociaux, opérateurs). <Todo>limitation de responsabilité souhaitée</Todo></p> },
    { title: 'Modification des conditions', body: <p>Ces conditions peuvent évoluer. La version en vigueur est celle publiée sur cette page à la date de votre commande.</p> },
    { title: 'Droit applicable et contact', body: <p>Ces conditions sont soumises au droit haïtien. <Todo>tribunal compétent</Todo> Pour toute question ou réclamation, contactez-nous {contact}.</p> },
  ],
}

const mentions: Page = {
  title: 'Mentions légales',
  intro: <p>Informations sur l’éditeur et l’hébergeur du site geniusagency.net.</p>,
  sections: [
    { title: 'Éditeur du site', body: <p>Genius Agency HT. <Todo>forme juridique, adresse du siège, NIF ou numéro d’enregistrement</Todo></p> },
    { title: 'Responsable de la publication', body: <p><Todo>nom et fonction du responsable de la publication</Todo></p> },
    { title: 'Hébergement', body: <p>Firebase Hosting, Google LLC, 1600 Amphitheatre Parkway, Mountain View, CA 94043, États-Unis. Nom de domaine enregistré auprès de Hostinger.</p> },
    { title: 'Propriété intellectuelle', body: <p>Le nom Genius Agency HT, le logo, les textes, visuels et contenus des formations sont la propriété de Genius Agency HT ou de leurs auteurs. Toute reproduction ou diffusion sans autorisation est interdite.</p> },
    { title: 'Contact', body: <p>Écrivez-nous {contact}.</p> },
  ],
}

const pages = { confidentialite, conditions, 'mentions-legales': mentions } as const

export function Legal() {
  const route = useRoute() as keyof typeof pages
  const page = pages[route] ?? mentions
  return <section className="shell section legal" aria-labelledby="legal-title">
    <p className="eyebrow"><FileText size={14} aria-hidden="true" /> Informations légales</p>
    <h1 id="legal-title">{page.title}</h1>
    <p className="legal-updated">Dernière mise à jour : {UPDATED}</p>
    <div className="legal-intro">{page.intro}</div>
    <nav className="legal-toc" aria-label="Sommaire"><ol>{page.sections.map((s, i) => <li key={s.title}><a href={`/${route}`} onClick={e => { e.preventDefault(); document.getElementById(`legal-${i}`)?.scrollIntoView() }}>{s.title}</a></li>)}</ol></nav>
    {page.sections.map((s, i) => <section key={s.title} id={`legal-${i}`} className="legal-section"><h2>{i + 1}. {s.title}</h2>{s.body}</section>)}
    <p className="legal-links">Voir aussi : {(['confidentialite', 'conditions', 'mentions-legales'] as const).filter(r => r !== route).map((r, i) => <span key={r}>{i > 0 && ' · '}<a href={href(r)}>{pages[r].title}</a></span>)}</p>
  </section>
}
