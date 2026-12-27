import { followAction } from "@/app/actions";
import type { FollowTarget } from "@/db/schema";
import { followState } from "@/lib/follows";
import { SignInLink } from "./sign-in-link";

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

  if (type === "user" && viewerId === id) {
    return <p className="muted">{label}</p>;
  }
  if (!viewerId) {
    return (
      <div className="flex items-center gap-3">
        <SignInLink className="button">Follow</SignInLink>
        <span className="muted">{label}</span>
      </div>
    );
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
