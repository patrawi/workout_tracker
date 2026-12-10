export default function OfflinePage() {
  return (
    <div className="min-h-[100dvh] bg-[var(--background)] flex items-center justify-center px-4">
      <div className="text-center max-w-md">
        <div className="text-6xl mb-6" aria-hidden="true">📡</div>
        <h1 className="page-title mb-3">
          You're offline / คุณออฟไลน์อยู่
        </h1>
        <p className="text-[var(--muted-foreground)] mb-8">
          Check your connection and try again. Some cached data may still be available.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-primary min-h-11"
        >
          Retry / ลองอีกครั้ง
        </button>
      </div>
    </div>
  );
}
