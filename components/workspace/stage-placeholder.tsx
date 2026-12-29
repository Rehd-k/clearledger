export function StagePlaceholder({
  title,
  stage,
  description,
}: {
  title: string;
  stage: string;
  description: string;
}) {
  return (
    <div className="space-y-3">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">Reserved for {stage}.</p>
      <p className="max-w-2xl text-muted-foreground">{description}</p>
    </div>
  );
}
