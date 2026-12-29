import { Send } from "lucide-react";
import styles from "./TravelLoading.module.css";

type LoadingView = "dashboard" | "trip" | "account" | "invite";

export function travelLoadingView(root?: string, id?: string): LoadingView {
  if ((root === "trips" && id) || root === "demo-trip") return "trip";
  if (root === "profile" || root === "settings") return "account";
  if (root === "invite") return "invite";
  return "dashboard";
}

function Shape({ className = "" }: { className?: string }) {
  return <span className={styles.shape + " " + className} data-loading-placeholder />;
}

function Lines() {
  return (
    <div className={styles.lines}>
      <Shape className={styles.lineMedium} />
      <Shape className={styles.lineShort} />
    </div>
  );
}

function Card() {
  return (
    <div className={styles.card}>
      <Shape className={styles.picture} />
      <div className={styles.cardText}>
        <Lines />
        <Shape className={styles.lineTiny} />
      </div>
    </div>
  );
}

function PlaceholderRows() {
  return (
    <div className={styles.rows}>
      {[0, 1, 2].map((row) => (
        <div className={styles.row} key={row}>
          <Shape className={styles.rowIcon} />
          <Lines />
          <Shape className={styles.rowEnd} />
        </div>
      ))}
    </div>
  );
}

function LoadingMessage({ label }: { label: string }) {
  return (
    <div className={styles.message} role="status" aria-live="polite" aria-atomic="true">
      <span className={styles.spinner} aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        <small>ViVu đang chuẩn bị dữ liệu cho bạn.</small>
      </span>
    </div>
  );
}

function ShellPlaceholder({ view }: { view: LoadingView }) {
  return (
    <div className={styles.placeholderArea} aria-hidden="true">
      <div className={styles.pageHeading}>
        <div className={styles.headingText}>
          <Shape className={styles.eyebrow} />
          <Shape className={styles.heading} />
          <Shape className={styles.subtitle} />
        </div>
        <Shape className={styles.action} />
      </div>
      {view === "dashboard" ? (
        <>
          <div className={styles.hero}>
            <Shape className={styles.heroTag} />
            <Shape className={styles.heading} />
            <Shape className={styles.lineMedium} />
          </div>
          <div className={styles.listHeading}>
            <Shape className={styles.sectionTitle} />
            <Shape className={styles.filter} />
          </div>
          <div className={styles.cards}>
            {[0, 1, 2].map((index) => <Card key={index} />)}
          </div>
        </>
      ) : (
        <>
          {view === "trip" && (
            <div className={styles.tabs}>
              {[0, 1, 2, 3, 4].map((index) => <Shape className={styles.tab} key={index} />)}
            </div>
          )}
          <div className={styles.contentCard}>
            <Shape className={styles.sectionTitle} />
            <PlaceholderRows />
          </div>
        </>
      )}
    </div>
  );
}

// Full-screen first-load skeleton. It receives only the route *kind*, never
// account identity, cached trip names, or other potentially private data.
export function TravelLoading({ view = "dashboard" }: { view?: LoadingView }) {
  const label =
    view === "invite" ? "Đang tải lời mời…"
    : view === "account" ? "Đang tải tài khoản…"
    : "Đang tải chuyến đi…";
  return (
    <main className={styles.shell} data-testid="travel-loading" data-loading-view={view} aria-label="ViVu">
      <div className={styles.sidebar} aria-hidden="true">
        <div className={styles.brand}>
          <span className={styles.brandMark}><Send /></span><span>ViVu</span>
        </div>
        <div className={styles.sideRows}>
          <Shape className={styles.sideActive} />
          <Shape className={styles.sideLine} />
          {view === "trip" && [0, 1, 2, 3].map((index) => <Shape key={index} className={styles.sideLink} />)}
          <div className={styles.sideDivider} />
          {[0, 1, 2].map((index) => (
            <div className={styles.sideItem} key={index}>
              <Shape className={styles.thumbnail} /><Shape className={styles.sideLine} />
            </div>
          ))}
        </div>
        <div className={styles.account}>
          <Shape className={styles.avatar} /><Lines />
        </div>
      </div>
      <div className={styles.main}>
        <LoadingMessage label={label} />
        <div aria-busy="true">
          <ShellPlaceholder view={view} />
        </div>
      </div>
    </main>
  );
}

// Secondary loading states stay inside the already verified application
// shell. The status remains readable and placeholders stay noninteractive.
export function TravelPanelLoading() {
  return (
    <div className={styles.panel} data-testid="travel-panel-loading">
      <LoadingMessage label="Đang tải nội dung…" />
      <div aria-busy="true" aria-hidden="true">
        <PlaceholderRows />
      </div>
    </div>
  );
}
