package com.yesolve.click;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.android.gms.ads.MediaContent;
import com.google.android.gms.ads.nativead.MediaView;
import com.google.android.gms.ads.nativead.NativeAd;
import com.google.android.gms.ads.nativead.NativeAdView;

/**
 * 程式化建立 NativeAdView 卡片（深色面板，貼合工作室深色調性）。
 * 依版位高度預算自動選擇左右雙欄（橫向緊湊）或垂直完整版面，
 * 並先註冊所有 asset views 再呼叫 setNativeAd，確保 Google 正確歸因曝光與點擊。
 */
final class NativeAdCardBuilder {

    private static final String TAG = "StartupAd";
    /** 網頁未提供廣告槽高度時的預設卡片高度（dp） */
    static final float DEFAULT_AD_HEIGHT_DP = 220f;
    /** AdMob 原生影片規範：MediaView 寬高皆不得小於 120dp（留 4dp 安全餘裕防四捨五入誤差） */
    private static final int MIN_MEDIA_DP = 124;
    /** 垂直卡片要容納 >= 124dp MediaView 與標示列／標題／CTA 所需的最低高度預算（dp） */
    private static final int VERTICAL_MIN_BUDGET_DP = 264;
    /** 右上角為 AdChoices 圖示預留的寬度（dp），避免與廣告商文字重疊 */
    private static final int AD_CHOICES_CLEARANCE_DP = 22;

    private NativeAdCardBuilder() {
    }

    /**
     * maxHeightDp ＝ 網頁設計好的廣告槽高度：
     * - 高度充裕（>= VERTICAL_MIN_BUDGET_DP）或寬度極窄時採垂直卡片，確保 MediaView >= 124dp。
     * - 高度精簡（< VERTICAL_MIN_BUDGET_DP 且寬度 >= 260dp）改採左右雙欄卡片：
     *   左側 MediaView 至少 124x124dp，右側排廣告標示／標題／內文／CTA，
     *   同時滿足 AdMob 影片最小 120x120dp 規範與不超出廣告槽高度。
     */
    static NativeAdView build(Activity activity, NativeAd ad, float widthDp, float maxHeightDp) {
        int budgetDp = (int) Math.max(0f, Math.floor(maxHeightDp));
        if (budgetDp < VERTICAL_MIN_BUDGET_DP && widthDp >= 260f) {
            return buildHorizontal(activity, ad, widthDp, budgetDp);
        }
        return buildVertical(activity, ad, widthDp, budgetDp);
    }

    /** 左右雙欄緊湊卡片：左側 MediaView >= 124x124dp，右側文字與 CTA，貼合 150~260dp 廣告槽。 */
    private static NativeAdView buildHorizontal(Activity activity, NativeAd ad, float widthDp, int budgetDp) {
        float density = activity.getResources().getDisplayMetrics().density;
        int padDp = budgetDp >= 180 ? 10 : 8;
        int pad = dp(density, padDp);
        int innerHeightDp = Math.max(MIN_MEDIA_DP, budgetDp - padDp * 2);

        LinearLayout card = createCardLayout(activity, density, LinearLayout.HORIZONTAL, pad);
        card.setGravity(Gravity.CENTER_VERTICAL);

        MediaView mediaView = null;
        MediaContent mediaContent = ad.getMediaContent();
        if (mediaContent != null) {
            int maxMediaWidthDp = Math.max(MIN_MEDIA_DP, Math.min(180, Math.round(widthDp * 0.45f)));
            float ratio = mediaContent.getAspectRatio() > 0f ? mediaContent.getAspectRatio() : 1.5f;
            int mediaHeightDp = Math.max(MIN_MEDIA_DP, Math.min(innerHeightDp, Math.round(maxMediaWidthDp / ratio)));
            int mediaWidthDp = Math.max(MIN_MEDIA_DP, Math.min(maxMediaWidthDp, Math.round(mediaHeightDp * ratio)));
            if (mediaWidthDp < MIN_MEDIA_DP) mediaWidthDp = MIN_MEDIA_DP;
            mediaView = new MediaView(activity);
            LinearLayout.LayoutParams mediaLp = new LinearLayout.LayoutParams(
                dp(density, mediaWidthDp), dp(density, mediaHeightDp));
            mediaView.setLayoutParams(mediaLp);
            card.addView(mediaView);
            Log.i(TAG, "Horizontal MediaView dp=" + mediaWidthDp + "x" + mediaHeightDp + " budgetDp=" + budgetDp);
        }

        LinearLayout rightCol = new LinearLayout(activity);
        rightCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams rightLp = new LinearLayout.LayoutParams(
            0, LinearLayout.LayoutParams.MATCH_PARENT, 1f);
        if (mediaView != null) rightLp.leftMargin = dp(density, 10);
        rightCol.setLayoutParams(rightLp);

        TextView[] advertiserHolder = new TextView[1];
        rightCol.addView(createBadgeRow(activity, ad, density, advertiserHolder));

        TextView headlineView = null;
        if (!TextUtils.isEmpty(ad.getHeadline())) {
            headlineView = new TextView(activity);
            headlineView.setText(ad.getHeadline());
            headlineView.setTextColor(Color.WHITE);
            headlineView.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 14);
            headlineView.setTypeface(Typeface.DEFAULT_BOLD);
            headlineView.setMaxLines(2);
            headlineView.setEllipsize(TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            hLp.topMargin = dp(density, 6);
            headlineView.setLayoutParams(hLp);
            rightCol.addView(headlineView);
        }

        TextView bodyView = null;
        boolean showBody = innerHeightDp >= 140 && !TextUtils.isEmpty(ad.getBody());
        if (showBody) {
            bodyView = new TextView(activity);
            bodyView.setText(ad.getBody());
            bodyView.setTextColor(Color.parseColor("#D1D5DB"));
            bodyView.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 11);
            bodyView.setMaxLines(innerHeightDp >= 176 ? 2 : 1);
            bodyView.setEllipsize(TextUtils.TruncateAt.END);
            bodyView.setLineSpacing(dp(density, 1), 1f);
            LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            bLp.topMargin = dp(density, 4);
            bodyView.setLayoutParams(bLp);
            rightCol.addView(bodyView);
        }

        TextView starsView = null;
        if (innerHeightDp >= 180 && ad.getStarRating() != null && ad.getStarRating() > 0) {
            starsView = createStarsView(activity, ad, density, 4);
            rightCol.addView(starsView);
        }

        View spacer = new View(activity);
        spacer.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        rightCol.addView(spacer);

        int ctaHeightDp = innerHeightDp >= 160 ? 36 : 32;
        Button cta = createCtaButton(activity, ad, density, ctaHeightDp, 12, 8, 6);
        rightCol.addView(cta);
        card.addView(rightCol);

        int cardHeightPx = budgetDp >= MIN_MEDIA_DP + padDp * 2
            ? dp(density, budgetDp)
            : ViewGroup.LayoutParams.WRAP_CONTENT;
        return bindNativeAdView(
            activity, card, cardHeightPx, mediaView, headlineView, bodyView, advertiserHolder[0], starsView, cta, ad);
    }

    /** 垂直完整卡片：確保 MediaView 高度 >= MIN_MEDIA_DP，內文與評星不壓縮媒體低於最低規範。 */
    private static NativeAdView buildVertical(Activity activity, NativeAd ad, float widthDp, int budgetDp) {
        float density = activity.getResources().getDisplayMetrics().density;

        // ---- 版面高度預算（dp）----
        int padDp = 10;
        int badgeDp = 18;
        int gapDp = 8;
        int gapCtaDp = 10;
        int gapBodyDp = 6;
        int gapStarsDp = 6;
        int headlineDp = 40;  // 標題最多兩行
        int bodyDp = 34;      // 內文最多兩行
        int starsDp = 16;
        int ctaDp = 40;

        int fixedDp = padDp * 2 + badgeDp + gapDp + gapDp + headlineDp + gapCtaDp + ctaDp;
        int freeDp = budgetDp - fixedDp;
        // 媒體至少保留 MIN_MEDIA_DP（>= 120dp），否則先捨棄內文／評星
        boolean showBody = freeDp - (gapBodyDp + bodyDp) >= MIN_MEDIA_DP && !TextUtils.isEmpty(ad.getBody());
        boolean showStars = showBody && ad.getStarRating() != null && ad.getStarRating() > 0
                && freeDp - (gapBodyDp + bodyDp) - (gapStarsDp + starsDp) >= MIN_MEDIA_DP;
        int mediaDp = freeDp
                - (showBody ? gapBodyDp + bodyDp : 0)
                - (showStars ? gapStarsDp + starsDp : 0);
        mediaDp = Math.max(MIN_MEDIA_DP, Math.min(mediaDp, 180));

        LinearLayout card = createCardLayout(activity, density, LinearLayout.VERTICAL, dp(density, padDp));

        TextView[] advertiserHolder = new TextView[1];
        card.addView(createBadgeRow(activity, ad, density, advertiserHolder));

        // 媒體視覺（嚴格保證 >= 124dp，滿足 AdMob 影片最小 120x120dp 規範）
        MediaView mediaView = null;
        TextView headlineView = null;
        TextView bodyView = null;
        TextView starsView = null;
        MediaContent mediaContent = ad.getMediaContent();
        if (mediaContent != null) {
            mediaView = new MediaView(activity);
            LinearLayout.LayoutParams mediaLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(density, mediaDp));
            mediaLp.topMargin = dp(density, gapDp);
            mediaView.setLayoutParams(mediaLp);
            card.addView(mediaView);
            Log.i(TAG, "Vertical MediaView heightDp=" + mediaDp + " budgetDp=" + budgetDp);
        }

        if (!TextUtils.isEmpty(ad.getHeadline())) {
            headlineView = new TextView(activity);
            headlineView.setText(ad.getHeadline());
            headlineView.setTextColor(Color.WHITE);
            headlineView.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 15);
            headlineView.setTypeface(Typeface.DEFAULT_BOLD);
            headlineView.setMaxLines(2);
            headlineView.setEllipsize(TextUtils.TruncateAt.END);
            headlineView.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout.LayoutParams hLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(density, headlineDp));
            hLp.topMargin = dp(density, gapDp);
            headlineView.setLayoutParams(hLp);
            card.addView(headlineView);
        }

        if (showBody) {
            bodyView = new TextView(activity);
            bodyView.setText(ad.getBody());
            bodyView.setTextColor(Color.parseColor("#D1D5DB"));
            bodyView.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 12);
            bodyView.setMaxLines(2);
            bodyView.setEllipsize(TextUtils.TruncateAt.END);
            bodyView.setGravity(Gravity.CENTER_VERTICAL);
            bodyView.setLineSpacing(dp(density, 2), 1f);
            LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(density, bodyDp));
            bLp.topMargin = dp(density, gapBodyDp);
            bodyView.setLayoutParams(bLp);
            card.addView(bodyView);
        }

        if (showStars) {
            starsView = createStarsView(activity, ad, density, gapStarsDp);
            card.addView(starsView);
        }

        Button cta = createCtaButton(activity, ad, density, ctaDp, 13, 10, gapCtaDp);
        card.addView(cta);

        return bindNativeAdView(
            activity,
            card,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            mediaView,
            headlineView,
            bodyView,
            advertiserHolder[0],
            starsView,
            cta,
            ad
        );
    }

    private static LinearLayout createCardLayout(Activity activity, float density, int orientation, int padPx) {
        LinearLayout card = new LinearLayout(activity);
        card.setOrientation(orientation);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#111827"));
        bg.setCornerRadius(dp(density, 14));
        card.setBackground(bg);
        card.setPadding(padPx, padPx, padPx, padPx);
        return card;
    }

    private static LinearLayout createBadgeRow(Activity activity, NativeAd ad, float density, TextView[] advertiserHolder) {
        // 「廣告」標示列（Google 原生廣告政策：必須讓使用者明確辨識）+
        // advertiser（右側保留 AdChoices 圖示空間，並透過 setAdvertiserView 註冊）
        LinearLayout row = new LinearLayout(activity);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rowLp.rightMargin = dp(density, AD_CHOICES_CLEARANCE_DP);
        row.setLayoutParams(rowLp);

        TextView badge = new TextView(activity);
        badge.setText("廣告");
        badge.setTextColor(Color.WHITE);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 10);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#374151"));
        badgeBg.setCornerRadius(dp(density, 4));
        badge.setBackground(badgeBg);
        badge.setPadding(dp(density, 6), dp(density, 2), dp(density, 6), dp(density, 2));
        badge.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        row.addView(badge);

        if (!TextUtils.isEmpty(ad.getAdvertiser())) {
            TextView advertiser = new TextView(activity);
            advertiser.setText(ad.getAdvertiser());
            advertiser.setTextColor(Color.parseColor("#9CA3AF"));
            advertiser.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 11);
            advertiser.setMaxLines(1);
            advertiser.setEllipsize(TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams advLp = new LinearLayout.LayoutParams(0,
                LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            advLp.leftMargin = dp(density, 8);
            advertiser.setLayoutParams(advLp);
            row.addView(advertiser);
            advertiserHolder[0] = advertiser;
        }
        return row;
    }

    private static TextView createStarsView(Activity activity, NativeAd ad, float density, int topMarginDp) {
        TextView stars = new TextView(activity);
        stars.setText("★ " + ad.getStarRating());
        stars.setTextColor(Color.parseColor("#FBBF24"));
        stars.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 11);
        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        sLp.topMargin = dp(density, topMarginDp);
        stars.setLayoutParams(sLp);
        return stars;
    }

    private static Button createCtaButton(
        Activity activity,
        NativeAd ad,
        float density,
        int heightDp,
        int textSizeDp,
        int cornerDp,
        int topMarginDp
    ) {
        Button cta = new Button(activity);
        cta.setText(TextUtils.isEmpty(ad.getCallToAction()) ? "瞭解更多" : ad.getCallToAction());
        cta.setTextColor(Color.WHITE);
        cta.setAllCaps(false);
        cta.setTextSize(TypedValue.COMPLEX_UNIT_DIP, textSizeDp);
        cta.setTypeface(Typeface.DEFAULT_BOLD);
        cta.setStateListAnimator(null);
        cta.setMinHeight(0);
        cta.setMinimumHeight(0);
        cta.setPadding(dp(density, 12), 0, dp(density, 12), 0);
        GradientDrawable ctaBg = new GradientDrawable();
        ctaBg.setColor(Color.parseColor("#2563EB"));
        ctaBg.setCornerRadius(dp(density, cornerDp));
        cta.setBackground(ctaBg);
        LinearLayout.LayoutParams ctaLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(density, heightDp));
        ctaLp.topMargin = dp(density, topMarginDp);
        cta.setLayoutParams(ctaLp);
        return cta;
    }

    private static NativeAdView bindNativeAdView(
        Activity activity,
        View card,
        int cardHeightPx,
        MediaView mediaView,
        TextView headlineView,
        TextView bodyView,
        TextView advertiserView,
        TextView starsView,
        Button cta,
        NativeAd ad
    ) {
        NativeAdView adView = new NativeAdView(activity);
        card.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, cardHeightPx));
        adView.addView(card);

        // 註冊資產 views（曝光/點擊歸因與 AdMob 驗證器必需），順序：先註冊後 setNativeAd
        if (mediaView != null) adView.setMediaView(mediaView);
        if (headlineView != null) adView.setHeadlineView(headlineView);
        if (bodyView != null) adView.setBodyView(bodyView);
        if (advertiserView != null) adView.setAdvertiserView(advertiserView);
        if (starsView != null) adView.setStarRatingView(starsView);
        adView.setCallToActionView(cta);
        adView.setNativeAd(ad);
        return adView;
    }

    private static int dp(float density, int value) {
        return Math.round(value * density);
    }
}
