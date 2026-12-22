import { ageLabel, formatPartialDate, isBaby, todayJst, yearMonthLabel } from "../lib/dates";
import { FACILITY_KIND, SEX } from "../lib/labels";
import { prefectureName } from "../lib/prefectures";
import type { Facility, FacilityCard as FacilityCardData, NewsView, PhotoView, SealSummary } from "../lib/queries";

import { speciesIconUrl } from "../lib/species-icons";

export { speciesIconUrl };

/** 種のアイコン。name を渡すと代替テキストになる。文字と並べるときは渡さない（装飾扱い） */
export function SpeciesIcon({
  slug,
  size = 20,
  name,
  class: cls,
}: {
  slug: string;
  size?: number;
  name?: string;
  class?: string;
}) {
  return (
    <img
      class={`sp-icon${cls ? ` ${cls}` : ""}`}
      src={speciesIconUrl(slug)}
      alt={name ?? ""}
      title={name}
      width={size}
      height={size}
    />
  );
}

/** 写真がある個体は写真を、ない個体は写真の代わりに種のアイコンを大きく表示する */
/** extra はカードの末尾に添える一行（例: 更新日） */
export function SealCard({ seal, today = todayJst(), extra }: { seal: SealSummary; today?: string; extra?: string }) {
  const photo = seal.photo_id ? photoUrl(seal.photo_id, "thumb") : null;
  const baby = isBaby(seal.birth_date, seal.death_date, today);
  const icon = speciesIconUrl(seal.species_slug);
  return (
    <a href={`/seals/${seal.id}`} class={`seal-card sex-${seal.sex}${seal.death_date ? " dead" : ""}`}>
      {baby && <span class="ribbon">赤ちゃん</span>}
      <span class="top">
        <span class="pic-wrap">
          {photo ? (
            <>
              <span class="pic">
                <img src={photo} alt="" loading="lazy" />
              </span>
              <img
                class="species-icon"
                src={icon}
                alt={seal.species_name}
                title={seal.species_name}
                width={40}
                height={40}
              />
            </>
          ) : (
            <span class="pic no-photo">
              <img src={icon} alt={seal.species_name} title={seal.species_name} width={112} height={112} />
            </span>
          )}
        </span>
      </span>
      <span class="body">
        <span>
          <span class="name">{seal.name}</span>
          <span class="visually-hidden">（{seal.death_date ? "永眠" : SEX[seal.sex]}）</span>
        </span>
        <span class="small muted">
          {ageLabel(seal.birth_date, !!seal.birth_date_estimated, seal.death_date, today)}
        </span>
        <span class="small muted">{seal.facility_name ?? "所在不明"}</span>
        {extra && <span class="small muted">{extra}</span>}
      </span>
    </a>
  );
}

/** 個体のカード（SealCard）と並べるための、同じ形の施設のカード */
export function FacilityTile({ facility, extra }: { facility: Facility; extra?: string }) {
  return (
    <a href={`/facilities/${facility.slug}`} class="seal-card facility">
      <span class="top">
        <span class="pic-wrap">
          <span class="pic no-photo">
            <img src="/img/facility.svg" alt="" width={112} height={112} />
          </span>
        </span>
      </span>
      <span class="body">
        <span class="name">{facility.name}</span>
        <span class="small muted">{facility.kind === "other" ? "施設" : FACILITY_KIND[facility.kind]}</span>
        <span class="small muted">{prefectureName(facility.prefecture_code)}</span>
        {extra && <span class="small muted">{extra}</span>}
      </span>
    </a>
  );
}

export function FacilityCard({ facility, extra }: { facility: FacilityCardData; extra?: string }) {
  return (
    <a href={`/facilities/${facility.slug}`} class="facility-card">
      <span class="head-row">
        <span class="name">{facility.name}</span>
        <span class="small muted">{facility.prefecture}</span>
      </span>
      <span class="tags">
        {facility.species.map((s) => (
          <span class="tag icon-tag">
            <SpeciesIcon slug={s.slug} size={18} />
            {s.name}
          </span>
        ))}
        {facility.baby && <span class="tag warm">赤ちゃん</span>}
      </span>
      <span class="small muted">
        {extra ??
          joinLabels(sealCountLabel(facility.count), facility.last_verified_on && `確認 ${facility.last_verified_on}`)}
      </span>
    </a>
  );
}

/**
 * 個体の登録は施設ごとに進み具合が違うため、0頭を「いない」とは表示しない。
 * 登録が済んでいないことは利用者には関係ないので、0頭のときは何も表示しない
 */
export function sealCountLabel(count: number): string {
  return count > 0 ? `登録されている個体 ${count} 頭` : "";
}

/** 空の項目を除いて「・」でつなぐ */
export function joinLabels(...labels: (string | null | undefined | false)[]): string {
  return labels.filter(Boolean).join(" ・ ");
}

export function photoUrl(id: string, size: "full" | "thumb") {
  return `/photos/${id}/${size}`;
}

/** タップすると拡大表示する（PhotoStrip も同じ）。使うページでは /js/lightbox.js を読み込む */
export function PhotoGrid({ photos }: { photos: PhotoView[] }) {
  if (photos.length === 0) return <p class="empty">まだ写真がありません。</p>;
  return (
    <div class="photo-grid" data-lightbox>
      {photos.map((p) => (
        <figure>
          <a href={photoUrl(p.id, "full")}>
            <img
              src={photoUrl(p.id, "thumb")}
              alt={`${p.facility_name}で撮影された写真`}
              loading="lazy"
              width={400}
              height={400}
            />
          </a>
          <figcaption>
            撮影：<a href={`/users/${p.user_public_id}`}>{p.display_name}</a> ・ {yearMonthLabel(p.visited_on)}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** 写真を横に並べ、スワイプやスクロールで送る帯。ページの上のほうに置き、ファーストビューで写真を見せる。
 * 施設をまたいで並べるときは withFacility で撮影した施設を添える */
export function PhotoStrip({ photos, withFacility = false }: { photos: PhotoView[]; withFacility?: boolean }) {
  return (
    <section class="photo-strip" data-lightbox aria-label="投稿された写真" tabindex={0}>
      {photos.map((p) => (
        <figure>
          <a href={photoUrl(p.id, "full")}>
            <img
              src={photoUrl(p.id, "thumb")}
              alt={`${p.facility_name}で撮影された写真`}
              loading="lazy"
              width={400}
              height={400}
            />
          </a>
          <figcaption>
            {withFacility && (
              <>
                <a href={`/facilities/${p.facility_slug}`}>{p.facility_name}</a>
                <br />
              </>
            )}
            撮影：<a href={`/users/${p.user_public_id}`}>{p.display_name}</a> ・ {yearMonthLabel(p.visited_on)}
          </figcaption>
        </figure>
      ))}
    </section>
  );
}

/** パンくず。items の最後は今いるページで、リンクにしない */
export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav class="breadcrumb" aria-label="パンくず">
      {items.flatMap((it, i) => [
        ...(i > 0 ? [<span>/</span>] : []),
        it.href ? <a href={it.href}>{it.label}</a> : <span>{it.label}</span>,
      ])}
    </nav>
  );
}

/** Google アカウントだけで入るため、ログインと新規登録は同じ入口になる。初めての人にも自分向けだと分かる文言にする */
export const LOGIN_LABEL = "ログイン / 新規登録";

export function loginHref(next: string): string {
  return `/auth/login?next=${encodeURIComponent(next)}`;
}

/** ログインしていない人に、ログインすると何ができるかを伝える */
export function LoginNote({ next, can }: { next: string; can: string }) {
  return (
    <p class="small muted" style="margin:0">
      <a href={loginHref(next)}>{LOGIN_LABEL}</a>すると{can}。Google アカウントで、初めての方もすぐに始められます。
    </p>
  );
}

/** loginNext を渡すとログインしていない人向けの表示になり、押すとログインしてからこのページに戻る */
export function FavoriteButton({
  action,
  on,
  label,
  loginNext,
}: {
  action: string;
  on: boolean;
  label: string;
  loginNext?: string;
}) {
  if (loginNext !== undefined) {
    return <a class="btn warm-outline" href={loginHref(loginNext)}>{`${label}に登録`}</a>;
  }
  return (
    <form method="post" action={action} class="inline">
      <button type="submit" class={on ? "btn warm" : "btn warm-outline"} aria-pressed={on ? "true" : "false"}>
        {on ? `${label}に登録済み` : `${label}に登録`}
      </button>
    </form>
  );
}

export function Avatar({ name }: { name: string | null }) {
  return (
    <span class="avatar" aria-hidden="true">
      {(name ?? "?").slice(0, 1)}
    </span>
  );
}

/**
 * ニュースの一覧。見出しは元の記事へのリンクにし、結びついた施設・個体・種を添える。
 * links を false にすると添えない（施設や個体のページで、そのページ自身が並ぶのを避けるため）
 */
export function NewsList({ news, links = true }: { news: NewsView[]; links?: boolean }) {
  return (
    <ul class="list news-list">
      {news.map((n) => (
        <li>
          <a class="news-title" href={n.url} target="_blank" rel="noopener">
            {n.title}
          </a>
          <div class="small muted">
            <time datetime={n.published_on}>{formatPartialDate(n.published_on)}</time> ・ {n.source}
          </div>
          {links && n.facilities.length + n.seals.length + n.species.length > 0 && (
            <div class="tags">
              {n.facilities.map((f) => (
                <a class="tag gray" href={`/facilities/${f.slug}`}>
                  {f.name}
                </a>
              ))}
              {n.seals.map((s) => (
                <a class="tag ok" href={`/seals/${s.id}`}>
                  {s.name}
                </a>
              ))}
              {n.species.map((sp) => (
                <a class="tag icon-tag" href={`/species/${sp.slug}`}>
                  <SpeciesIcon slug={sp.slug} size={18} />
                  {sp.name_ja}
                </a>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 外部の記事へのリンク集であることと、内容は元の記事で確かめてほしいことを伝える */
export function NewsNote() {
  return (
    <p class="small muted" style="margin:0">
      インターネット上で公開されたアザラシのニュースへのリンクです。内容は各媒体のページでご確認ください。
    </p>
  );
}
