export default function Loading({ label = 'Loading studio...' }) {
  return <div className="loading-state"><span className="spinner" />{label}</div>;
}
