/**
 * A round picture of a character or persona, or their first letter when there is none.
 *
 * @param props - The stored picture, a data URL, and the name it belongs to. The name is shown beside the
 * avatar wherever one is used, so the avatar is decoration and has no text of its own.
 */
export function Avatar({ picture, name, size = "md" }: { picture?: string; name: string; size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-20 text-2xl" : "size-10 text-base";
  if (picture) {
    return <img src={picture} alt="" className={`${box} shrink-0 rounded-full object-cover`} />;
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} bg-surface text-text-secondary inline-flex shrink-0 items-center justify-center rounded-full font-bold`}
    >
      {Array.from(name)[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
