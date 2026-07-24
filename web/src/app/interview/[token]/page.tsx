import { InterviewRoom } from "@/components/InterviewRoom";

type Props = {
  params: Promise<{ token: string }>;
};

export default async function InterviewPage({ params }: Props) {
  const { token } = await params;
  return <InterviewRoom token={token} />;
}
