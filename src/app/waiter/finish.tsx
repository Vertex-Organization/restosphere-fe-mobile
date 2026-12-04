import { Redirect } from "expo-router";
import { MissingSession, useServiceSession } from "@/features/waiter/components/service-ui";

export default function FinishRedirect() {
  const session = useServiceSession();
  return session ? (
    <Redirect href={{ pathname: "/waiter/tables/[id]", params: { id: session.id } }} />
  ) : (
    <MissingSession />
  );
}
