/** Shapes the API accepts for polity members, reigns, offices and subject links. Dates are text. */
import { z } from "zod";
import { ACCESSIONS, OBLIGATIONS, SUBJECT_KINDS } from "@lore/core";

const id = z.string().min(1);
const note = z.string().max(4000).optional();
/** When it held, e.g. "1598..1685". Empty: as long as both sides exist. */
const time = z.string().max(200).optional();

export const MembershipInputSchema = z
  .object({ polity: id, member: id, standing: z.string().trim().min(1).max(80), note, time })
  .strict();
export type MembershipInput = z.input<typeof MembershipInputSchema>;

export const ReignInputSchema = z
  .object({
    polity: id,
    rulers: z.array(id).min(1).max(20),
    title: z.string().trim().max(80).optional(),
    how: z.enum(ACCESSIONS).nullable().optional(),
    note,
    time,
  })
  .strict();
export type ReignInput = z.input<typeof ReignInputSchema>;

export const OfficeInputSchema = z
  .object({ polity: id, office: z.string().trim().min(1).max(120), holder: id, note, time })
  .strict();
export type OfficeInput = z.input<typeof OfficeInputSchema>;

export const SubjectLinkInputSchema = z
  .object({
    subject: id,
    overlord: id,
    kind: z.enum(SUBJECT_KINDS),
    obligation: z.enum(OBLIGATIONS).default("normal"),
    terms: z.string().max(4000).optional(),
    note,
    time,
  })
  .strict();
export type SubjectLinkInput = z.input<typeof SubjectLinkInputSchema>;
