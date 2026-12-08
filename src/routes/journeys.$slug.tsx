import { getPersona } from "@/features/explore/data/personas";
import { PersonaPage } from "@/features/explore/pages/journeys";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/journeys/$slug")({
  head: ({ params }) => {
    const persona = getPersona(params.slug);
    return exploreHead(
      persona ? persona.name : "Life transition journeys",
      persona?.intro ?? "Explore furnished stays for the transitions life brings next.",
    );
  },
  component: Page,
});

function Page() {
  const { slug } = Route.useParams();
  return <PersonaPage slug={slug} />;
}
