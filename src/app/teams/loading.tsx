export default function TeamsLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="正在加载课题组列表">
      <div className="h-16 animate-pulse rounded-xl bg-slate-200/70" />
      <div className="grid gap-5 md:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
    </div>
  );
}
