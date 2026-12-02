import { ChevronDown } from 'lucide-react'
import { Section } from './ui'

export const processSteps = [
  { title: 'Contact WhatsApp', text: 'Présentez-nous votre projet en quelques mots.' },
  { title: 'Analyse de vos besoins', text: 'Nous précisons les objectifs, le budget et les délais.' },
  { title: 'Réalisation', text: 'Nous réalisons le travail convenu et vous informons de son avancement.' },
  { title: 'Livraison et suivi', text: 'Recevez vos livrables et faites le point avec notre équipe.' },
]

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
  return <Section id="faq" tone="alt" label="QUESTIONS FRÉQUENTES" title="Vos questions, nos réponses">
    <div className="faq-list">{questions.map(([question, answer]) => <details name="faq" className="glass" key={question}><summary>{question}<ChevronDown aria-hidden="true" size={19} /></summary>
      {typeof answer === 'string' ? <p>{answer}</p> : <div className="faq-steps"><p>{answer.intro}</p>
        <ol>{answer.steps.map(([title, text]) => <li key={title}><strong>{title}</strong> : {text}</li>)}</ol></div>}
    </details>)}</div>
  </Section>
}
