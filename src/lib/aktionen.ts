// Alle Aktionen unter /api/aktion/<name>. Eine neue Aktion steht hier und bekommt ihre Negativtests in tests/aktionen.test.ts.
import type { Aktion } from "./aktion";
import {
  geraetErfassen,
  geraetAendern,
  geraetAusgeben,
  geraetZuruecknehmen,
  geraetAusmustern,
} from "../modules/geraete";
import { personRolleSetzen, personAktivSetzen } from "../modules/personen";

export const AKTIONEN: Record<string, Aktion> = {
  geraet_erfassen: geraetErfassen,
  geraet_aendern: geraetAendern,
  geraet_ausgeben: geraetAusgeben,
  geraet_zuruecknehmen: geraetZuruecknehmen,
  geraet_ausmustern: geraetAusmustern,
  person_rolle_setzen: personRolleSetzen,
  person_aktiv_setzen: personAktivSetzen,
};
