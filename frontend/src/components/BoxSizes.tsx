import { pictureUrl } from "../utils/api";
import { boxOf, differentChoices, getSoldOut, type GroupChoice } from "../utils/dishOptions";
import "../styles/box-sizes.css";

interface Size {
  id: number;
  name: string;
  price: number;
  options: string | null;
  regularPrice?: number | null;
  forPlus?: boolean;
  leftToday?: number | null;
}

interface BoxSizesProps<T extends Size> {
  dish: string;
  sizes: T[];
  closed: boolean;
  onPick: (size: T, button: HTMLButtonElement) => void;
}

// "Elige 3 rollos", "Elige 1 rollo"
const choose = (count: number, name: string) => `Elige ${count} ${count === 1 ? name.toLowerCase().replace(/([ao])s$/, "$1") : name.toLowerCase()}`;
const money = (value: number) => `$${(Math.round((value + 1e-9) * 100) / 100).toFixed(2)}`;

// One of each category in turn, so the pictures show there is something to choose from
function samples(choices: GroupChoice[], count: number) {
  const withPicture = choices.filter((choice) => choice.picture && !choice.soldOut);
  const kinds = [...new Set(withPicture.map((choice) => choice.kind ?? ""))];
  const columns = kinds.map((kind) => withPicture.filter((choice) => (choice.kind ?? "") === kind));
  const longest = Math.max(0, ...columns.map((column) => column.length));
  return Array.from({ length: longest }, (_, row) => columns.flatMap((column) => column[row] ?? [])).flat().slice(0, count);
}

// The sizes of a box to fill, to compare at a glance: how much it brings, how many are chosen and what it costs
export function BoxSizes<T extends Size>({ dish, sizes, closed, onPick }: BoxSizesProps<T>) {
  const boxes = sizes.flatMap((size) => {
    const group = boxOf(size.options, size.id);
    return group?.units ? [{ size, group, each: size.price / group.units }] : [];
  });
  const prices = boxes.map((box) => box.each);
  const best = Math.max(...prices) > Math.min(...prices) ? Math.min(...prices) : null;
  return (
    <ul className="box-sizes">
      {boxes.map(({ size, group, each }) => {
        const soldOut = getSoldOut(size);
        const count = differentChoices(group);
        return (
          <li key={size.id}>
            <button
              type="button"
              disabled={!!soldOut || closed}
              onClick={(e) => onPick(size, e.currentTarget)}
              aria-label={`${dish}, ${size.name}, ${choose(count, group.name)}, ${money(size.price)}${soldOut ? `. ${soldOut}` : ""}`}
            >
              <span className="box-size"><b>{group.units}</b> {group.unitName}</span>
              {!size.name.includes(String(group.units)) && <span className="box-name">{size.name}</span>}
              <span className="box-pics" aria-hidden="true">
                {samples(group.choices, count).map((choice) => <img key={choice.name} src={pictureUrl(choice.picture!)} alt="" loading="lazy" />)}
              </span>
              <span className="box-count">{choose(count, group.name)}</span>
              <span className="box-price">
                <strong>{money(size.price)}</strong>
                {size.regularPrice && <s>{money(size.regularPrice)}</s>}
              </span>
              <small className={!soldOut && each === best ? "is-best" : undefined}>{soldOut ?? `${money(each)} c/u`}</small>
              {size.regularPrice && <span className="pc-promo" data-testid="catalog-promo">{size.forPlus ? "Tu precio Plus" : "Promo"}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
