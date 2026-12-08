export type WishMode = 'list' | 'surprise';

export interface WishItem {
  id: string;
  title: string;
  link: string;
  imageUrl: string;
  note: string;
}

export interface WishLetter {
  wishMode: WishMode;
  wishes: WishItem[];
  surpriseNote: string;
}

export type RoomStatus = 'waiting' | 'drawn' | 'closed';

export interface PublicParticipant {
  id: string;
  name: string;
  color: string;
  isAdmin: boolean;
  isParticipating: boolean;
  isReady: boolean;
  joinedAt: string;
}

export type OrnamentType = 'bauble' | 'snow_globe' | 'shape';
export type OrnamentFinish = 'shiny' | 'matte' | 'glitter';
export type OrnamentShape = 'star' | 'candy_cane' | 'heart';

export const ORNAMENT_PALETTE = [
  { hex: '#A61C24', label: 'Rojo' },
  { hex: '#1F5B3F', label: 'Verde' },
  { hex: '#1B2A5C', label: 'Azul marino' },
  { hex: '#D4A94F', label: 'Dorado' },
  { hex: '#EFE6D2', label: 'Crema' },
] as const;

export type OrnamentColorHex = (typeof ORNAMENT_PALETTE)[number]['hex'];

export interface OrnamentPosition {
  x: number;
  y: number;
  z: number;
}

export interface TreeOrnament {
  id: string;
  roomId: string;
  participantId: string;
  type: OrnamentType;
  color: OrnamentColorHex;
  finish: OrnamentFinish;
  ribbonColor: OrnamentColorHex;
  shape: OrnamentShape;
  slotId: string;
  position: OrnamentPosition;
  fromName: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrnamentSlot {
  id: string;
  label: string;
  position: OrnamentPosition;
}

export interface PublicRoom {
  code: string;
  name: string;
  eventDate: string;
  budget: string;
  adminParticipates: boolean;
  status: RoomStatus;
  version: number;
  drawnAt: string | null;
  closedAt: string | null;
  participants: PublicParticipant[];
  ornaments: TreeOrnament[];
}

export interface ExclusionPair {
  id: string;
  participantAId: string;
  participantBId: string;
}

export interface AssignmentReveal {
  recipientId: string;
  recipientName: string;
  recipientColor: string;
  wishMode: WishMode;
  wishes: WishItem[];
  surpriseNote: string;
}

export interface MePayload {
  participant: PublicParticipant;
  letter: WishLetter;
  exclusions?: ExclusionPair[];
  assignment?: AssignmentReveal | null;
}

export type WsEvent =
  | { type: 'room:state'; room: PublicRoom }
  | { type: 'participant:joined'; room: PublicRoom; participant: PublicParticipant }
  | { type: 'participant:ready'; room: PublicRoom; participantId: string; participantName: string }
  | { type: 'participant:removed'; room: PublicRoom; participantId: string }
  | { type: 'room:drawn'; room: PublicRoom }
  | { type: 'room:closed'; room: PublicRoom }
  | { type: 'room:deleted'; roomCode: string }
  | { type: 'ornament:updated'; room: PublicRoom; ornament: TreeOrnament }
  | { type: 'ornament:deleted'; room: PublicRoom; ornamentId: string }
  | { type: 'error'; message: string };
