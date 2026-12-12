import { followAction } from "@/app/actions";
import type { FollowTarget } from "@/db/schema";
import { followState } from "@/lib/follows";

export async function FollowButton({
  type,
  id,
  viewerId,
}: {
  type: FollowTarget;
  id: string;
  viewerId?: string;
}) {
  const { followers, following } = await followState(viewerId, type, id);
  const label = followers === 1 ? "1 follower" : `${followers} followers`;

  if (!viewerId || (type === "user" && viewerId === id)) {
    return <p className="muted">{label}</p>;
  }
  return (
    <form
      action={followAction.bind(null, type, id)}
      className="flex items-center gap-3"
    >
      <button type="submit" className={following ? "button-outline" : "button"}>
        {following ? "Following" : "Follow"}
      </button>
      <span className="muted">{label}</span>
    </form>
  );
}
