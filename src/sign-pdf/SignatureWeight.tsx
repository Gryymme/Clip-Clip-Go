import {maxWeight} from './signatureModel';

export default function SignatureWeight({weight,change,disabled}:{
  weight:number; change:(weight:number)=>void; disabled:boolean;
}) {
  const current = weight > 0 ? '+' + weight : String(weight);
  return <div className="signature-weight" role="group" aria-label="Signature stroke weight">
    <div className="signature-weight-actions">
      <button type="button" className="sign-tool-button" aria-label="Thin signature strokes"
        title="Thinner" disabled={disabled || weight === -maxWeight} onClick={() => change(weight - 1)}>−</button>
      <output aria-label="Stroke weight">{current}</output>
      <button type="button" className="sign-tool-button" aria-label="Thicken signature strokes"
        title="Thicker" disabled={disabled || weight === maxWeight} onClick={() => change(weight + 1)}>+</button>
    </div>
  </div>;
}
