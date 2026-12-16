import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * V5-6.72 — Un seul « Retour », pour toute la plateforme.
 *
 * Avant ce lot, chaque page inventait le sien : un `← Retour au tableau de bord`
 * souligné ici, un bouton rond là, un lien de pied de page ailleurs. Trois formes
 * pour une seule action, et aucune ne se comportait pareil en arabe.
 *
 * La règle, désormais la même partout (Otrojah, Ahl Al-Quran, administration) :
 *
 *   · **une forme** — bouton discret, filet fin, chevron à gauche ;
 *   · **une place** — en tête de page, au début logique de la ligne (donc à
 *     droite en arabe) ;
 *   · **un comportement** — mène à la destination parente autorisée, jamais à
 *     l'historique du navigateur : un lien direct n'a pas d'historique, et
 *     « retour » ne doit pas vouloir dire « n'importe où ».
 *
 * Le composant est purement présentationnel (pas de hook) : il fonctionne aussi
 * bien dans une page serveur que dans un écran client. La flèche se retourne
 * seule en RTL : `dir` est hérité du document, et le chevron suit.
 */
export function BackButton({
  href,
  label,
  className,
}: {
  /** Destination parente autorisée (`/dashboard`, `/ahl-alquran`, `/portal`…). */
  href: string;
  /** Le mot traduit par l'appelant — même libellé dans les trois langues. */
  label: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        // `-ms-1` garde le texte aligné sur la colonne, l'icône dépassant à peine.
        "mb-4 -ms-1 inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3 py-1.5",
        "text-xs font-semibold text-forest-800 transition hover:border-[#c3d3c0] hover:bg-[#f8faf6]",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[rgba(200,146,62,.35)]",
        className,
      )}
    >
      <ChevronLeft size={14} aria-hidden className="rtl:rotate-180" />
      <span>{label}</span>
    </Link>
  );
}
