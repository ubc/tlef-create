import type { AuthoringArScavengerText } from '../../../services/api';
import ArScavengerReading, { ArScavengerGuidance } from '../../review/ArScavengerReading';

export default function NativeArScavengerReading({ reading }: { reading?: AuthoringArScavengerText }) {
  return <section aria-label="This version's AR reading">
    <ArScavengerReading slots={reading?.available ? reading.slots : undefined} />
    <ArScavengerGuidance />
  </section>;
}
