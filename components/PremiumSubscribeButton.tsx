export default function PremiumSubscribeButton() {
  return (
    <a
      href="/holdy-premium"
      className="premium-subscribe-button group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl px-5 py-2.5 text-sm font-extrabold text-white transition-all duration-300 hover:scale-105"
    >
      <span className="premium-shine" />

      <span className="relative z-10">💎</span>

      <span className="relative z-10">
        Subscribe to Get Premium
      </span>

      <span className="relative z-10">✨</span>
    </a>
  );
}
