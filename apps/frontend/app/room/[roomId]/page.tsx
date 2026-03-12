import { RoomPage } from '../../../src/modules/room/RoomPage';

interface RoomRouteProps {
  params: Promise<{ roomId: string }>;
}

export default async function RoomRoute({ params }: RoomRouteProps) {
  const resolved = await params;
  return <RoomPage roomId={resolved.roomId} />;
}
