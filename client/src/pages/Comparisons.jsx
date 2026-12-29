import { Card, LoadState, TextLink, useLoad } from "../components/ui/index.jsx";
import { api } from "../services/api.js";
import { formatDate } from "../services/format.js";

export default function Comparisons() {
  const { data, error, reload } = useLoad(() => api("GET", "/comparisons"), []);
  return (
    <>
      <h1 className="text-2xl font-semibold">Comparisons</h1>
      {!data ? <LoadState error={error} reload={reload} /> : data.items.length === 0 ? (
        <Card><p>You have no comparisons yet. <TextLink to="/reports">Select two or more reports</TextLink> to make one.</p></Card>
      ) : (
        <ul className="space-y-3">
          {data.items.map((item) => (
            <li key={item.id}>
              <Card>
                <TextLink to={`/comparisons/${item.id}`}>{item.title}</TextLink>
                <p className="mt-1 text-sm text-ink-muted">Saved {formatDate(item.createdAt)}</p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
