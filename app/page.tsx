import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-ivory p-8">
      <div className="text-center space-y-6 max-w-md">
        <h1 className="font-display text-4xl text-goldDark">Baby Name Reveal</h1>
        <p className="text-sm text-gray-500">Choose a screen to open:</p>
        <div className="flex flex-col gap-3">
          <Link href="/display" className="px-6 py-3 rounded-full bg-gold text-white font-medium">
            Event Display (TV / Projector)
          </Link>
          <Link href="/guest" className="px-6 py-3 rounded-full bg-blush text-goldDark font-medium">
            Guest Prediction Page (QR target)
          </Link>
          <Link href="/organizer" className="px-6 py-3 rounded-full bg-gray-800 text-white font-medium">
            Organizer Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
