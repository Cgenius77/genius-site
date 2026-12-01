import { ChevronDown, ClipboardList, MessageCircle, PackageCheck, Sparkles } from 'lucide-react'
import { Section } from './ui'

const steps = [
  { icon: MessageCircle, title: 'Contact WhatsApp', text: 'Présentez-nous votre projet en quelques mots.' },
  { icon: ClipboardList, title: 'Analyse de vos besoins', text: 'Nous précisons les objectifs, le budget et les délais.' },
  { icon: Sparkles, title: 'Réalisation', text: 'Nous réalisons le travail convenu et vous informons de son avancement.' },
  { icon: PackageCheck, title: 'Livraison et suivi', text: 'Recevez vos livrables et faites le point avec notre équipe.' },
]

export function About() {
  return <Section id="processus" label="EN 4 ÉTAPES" title="Notre processus">
    <ol className="timeline">{steps.map(({icon: Icon, title, text}, index) => <li key={title}><span className="step-number">0{index + 1}</span><Icon aria-hidden="true" /><h3>{title}</h3><p>{text}</p></li>)}</ol>
  </Section>
}

type Answer = string | { intro: string; steps: [title: string, text: string][] }
const questions: [question: string, answer: Answer][] = [
  ['Quels sont les délais de réalisation ?', 'Le délai dépend du service, du volume et des éléments à fournir. Nous vous communiquons un calendrier avant de démarrer.'],
  ['Quels moyens de paiement acceptez-vous ?', 'MonCash, NatCash, USDT et PayPal. Les frais et modalités vous sont confirmés avant tout paiement.'],
  ['Comment se déroulent les formations ?', 'Choisissez une formation, payez avec votre solde (accès immédiat) ou par MonCash, NatCash, USDT ou PayPal (accès après vérification). Vos cours sont ensuite disponibles depuis votre compte.'],
  ['Comment devenir agent affilié ?', {
    intro: 'Devenir agent affilié Genius Agency se fait en quatre étapes :',
    steps: [
      ['Inscription', 'créez votre compte et déposez votre demande pour devenir agent.'],
      ['Vérification', 'notre équipe étudie votre profil. Une fois votre candidature validée, un code d’agent personnel vous est attribué.'],
      ['Contrat', 'vous recevez sur WhatsApp le contrat d’agent affilié, à lire attentivement puis à accepter.'],
      ['Activation', 'votre badge d’agent est activé : vous pouvez commencer à recommander nos services et nos formations, et percevoir vos commissions.'],
    ],
  }],
]

export function FAQ() {
  return <Section id="faq" label="QUESTIONS FRÉQUENTES" title="Vos questions, nos réponses">
    <div className="faq-list">{questions.map(([question, answer]) => <details name="faq" className="glass" key={question}><summary>{question}<ChevronDown aria-hidden="true" size={19} /></summary>
      {typeof answer === 'string' ? <p>{answer}</p> : <div className="faq-steps"><p>{answer.intro}</p>
        <ol>{answer.steps.map(([title, text]) => <li key={title}><strong>{title}</strong> : {text}</li>)}</ol></div>}
    </details>)}</div>
  </Section>
}
