#define COBJMACROS
#define STRSAFE_NO_DEPRECATE
#define UNICODE
#define _UNICODE
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <commctrl.h>
#include <stdio.h>
#include <shobjidl.h>
#include "storage.h"
#include "translations.h"

enum Screen { INSTALL, REMOVE };
static enum Screen screen;
static HWND surface, progress;
static int dpi, percent, slide;
static DWORD started;
static BOOL motion;
static const Strings *copy = languages;
static HMODULE module;
static COLORREF ink, muted, paper, accent, track;
static HBITMAP scenes[3];
static HANDLE korean;
static const wchar_t *face(const wchar_t *text) {
    for (; *text; text++) if (*text >= 0xAC00 && *text <= 0xD7AF) return korean ? L"Overdot Setup KR" : L"Malgun Gothic";
    return L"Segoe UI";
}

static int px(int logical) {
    return MulDiv(logical, dpi, 96);
}

static void pill(HDC dc, int x, int y, int width, int height, COLORREF color) {
    HBRUSH brush = CreateSolidBrush(color);
    HGDIOBJ old = SelectObject(dc, brush);
    HGDIOBJ pen = SelectObject(dc, GetStockObject(NULL_PEN));
    RoundRect(dc, x, y, x + width, y + height, height, height);
    SelectObject(dc, pen);
    SelectObject(dc, old);
    DeleteObject(brush);
}

static void label(HDC dc, const wchar_t *text, int y, int height, int size, int weight, COLORREF color, UINT align) {
    int pad = size == 16 ? 72 : 38;
    RECT area = {px(pad), px(y), px(580-pad), px(y + height)};
    HFONT font = CreateFontW(-px(size), 0, 0, 0, weight, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face(text));
    HGDIOBJ old = SelectObject(dc, font);
    SetTextColor(dc, color);
    DrawTextW(dc, text, -1, &area, align | DT_NOPREFIX | DT_WORDBREAK);
    SelectObject(dc, old);
    DeleteObject(font);
}

static void draw(HWND target, HDC dc, int width, int height) {
    RECT rect = {0, 0, width, height};
    HBRUSH brush = CreateSolidBrush(paper);
    FillRect(dc, &rect, brush);
    DeleteObject(brush);
    SetBkMode(dc, TRANSPARENT);
    HDC image = CreateCompatibleDC(dc);
    SelectObject(image, scenes[slide]);
    AlphaBlend(dc, 0, px(16), px(580), px(170), image, 0, 0, 1160, 340, (BLENDFUNCTION){ AC_SRC_OVER, 0, 255, AC_SRC_ALPHA });
    DeleteDC(image);
    const wchar_t *headline[] = {copy->chat, copy->files, copy->tasks};
    const wchar_t *details[] = {copy->chatText, copy->filesText, copy->tasksText};
    const wchar_t *farewell[] = {copy->bye, copy->improve, copy->returnTitle};
    const wchar_t *message[] = {copy->byeText, copy->improveText, copy->returnText};
    label(dc, screen == INSTALL ? headline[slide] : farewell[slide], 191, 61, 24, 700, ink, DT_CENTER);
    label(dc, screen == INSTALL ? details[slide] : message[slide], 248, 78, 16, 400, muted, DT_CENTER);
    if (motion) {
        for (int i = 0; i < 3; i++)
            pill(dc, px(256 + 26 * i), px(318), px(i == slide ? 19 : 8), px(8), i == slide ? accent : track);
    }
    wchar_t value[12];
    swprintf(value, 12, L"%d%%", percent);
    label(dc, screen == INSTALL ? copy->install : copy->removing, 363, 25, 15, 600, ink, DT_LEFT);
    label(dc, value, 363, 25, 15, 600, muted, DT_RIGHT);
    pill(dc, px(38), px(397), px(504), px(9), track);
    if (percent) pill(dc, px(38), px(397), max(px(9), px(504)*percent/100), px(9), accent);
}

static LRESULT CALLBACK panel(HWND target, UINT msg, WPARAM w, LPARAM l, UINT_PTR id, DWORD_PTR data) {
    if (msg == WM_NCDESTROY) {
        RemoveWindowSubclass(target, panel, id);
        return DefSubclassProc(target, msg, w, l);
    }
    if (msg == WM_ERASEBKGND) return 1;
    if (msg == WM_PAINT) {
        PAINTSTRUCT paint;
        RECT rect;
        GetClientRect(target, &rect);
        HDC dc = BeginPaint(target, &paint);
        HDC buffer = CreateCompatibleDC(dc);
        HBITMAP bitmap = CreateCompatibleBitmap(dc, rect.right, rect.bottom);
        HGDIOBJ old = SelectObject(buffer, bitmap);
        draw(target, buffer, rect.right, rect.bottom);
        BitBlt(dc, 0, 0, rect.right, rect.bottom, buffer, 0, 0, SRCCOPY);
        SelectObject(buffer, old);
        DeleteObject(bitmap);
        DeleteDC(buffer);
        EndPaint(target, &paint);
        return 0;
    }
    if (msg == WM_TIMER && target == surface) {
        if (w == 2) {
            HWND parent = GetParent(surface);
            for (HWND item = GetWindow(parent, GW_CHILD); item; item = GetWindow(item, GW_HWNDNEXT)) {
                if (item != surface)
                    ShowWindow(item, SW_HIDE);
            }
            KillTimer(surface, 2);
            InvalidateRect(surface, NULL, FALSE);
            return 0;
        }
        int next = motion ? ((GetTickCount()-started)/5000)%3 : 0;
        int range = SendMessageW(progress, PBM_GETRANGE, FALSE, 0);
        int position = SendMessageW(progress, PBM_GETPOS, 0, 0);
        int current = range > 0 ? min(100, MulDiv(position, 100, range)) : 0;
        if (next != slide || current != percent) {
            slide = next;
            percent = current;
            InvalidateRect(target, NULL, FALSE);
        }
        return 0;
    }
    if (msg == WM_SETFOCUS || msg == WM_KILLFOCUS || msg == BM_SETSTATE) InvalidateRect(target, NULL, FALSE);
    return DefSubclassProc(target, msg, w, l);
}

static BOOL CALLBACK findProgress(HWND child, LPARAM unused) {
    wchar_t name[64];
    GetClassNameW(child, name, 64);
    if (lstrcmpiW(name, PROGRESS_CLASSW) != 0) return TRUE;
    progress = child;
    return FALSE;
}

static void windowIcons(HWND window) {
    int scale = GetDpiForWindow(window);
    for (int kind = ICON_SMALL; kind <= ICON_BIG; ++kind) {
        int size = GetSystemMetricsForDpi(kind == ICON_SMALL ? SM_CXSMICON : SM_CXICON, scale);
        HICON icon = LoadImageW(module, MAKEINTRESOURCEW(104), IMAGE_ICON, size, size, LR_SHARED);
        if (icon) SendMessageW(window, WM_SETICON, kind, (LPARAM)icon);
    }
}

static void palette(HWND parent) {
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN, (LPCWSTR)palette, &module);
    if (parent) windowIcons(parent);
    if (!korean) {
        HRSRC res = FindResourceW(module, MAKEINTRESOURCEW(106), RT_RCDATA);
        DWORD count;
        if (res) korean = AddFontMemResourceEx(LockResource(LoadResource(module, res)), SizeofResource(module, res), NULL, &count);
    }
    for (int i = 0; i < 3; i++) {
        if (scenes[i]) continue;
        HRSRC res = FindResourceW(module, MAKEINTRESOURCEW(101+i), RT_RCDATA);
        if (!res || SizeofResource(module, res) != 1160*340*4) return;
        BITMAPINFO info = { .bmiHeader = { sizeof(BITMAPINFOHEADER), 1160, -340, 1, 32, BI_RGB } };
        void *pixels = NULL;
        scenes[i] = CreateDIBSection(NULL, &info, DIB_RGB_COLORS, &pixels, NULL, 0);
        if (!pixels) return;
        CopyMemory(pixels, LockResource(LoadResource(module, res)), 1160*340*4);
    }
    SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &motion, 0);
    DWORD light = 1, size = sizeof(light);
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
        L"AppsUseLightTheme", RRF_RT_REG_DWORD, NULL, &light, &size);
    ink = light ? RGB(23,24,30) : RGB(250,250,251);
    paper = light ? RGB(255,255,255) : RGB(22,22,25);
    muted = light ? RGB(81,88,102) : RGB(191,194,204);
    track = light ? RGB(232,236,245) : RGB(54,58,68);
    accent = light ? RGB(61,113,236) : RGB(128,162,255);
    dpi = parent ? GetDpiForWindow(parent) : GetDpiForSystem();
    if (!dpi) dpi = 96;
}

static void show(HWND parent, enum Screen mode) {
    HIGHCONTRASTW contrast = { .cbSize = sizeof(HIGHCONTRASTW) };
    SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof(contrast), &contrast, 0);
    if (contrast.dwFlags & HCF_HIGHCONTRASTON) return;
    progress = NULL;
    EnumChildWindows(parent, findProgress, 0);
    if (!progress) return;
    palette(parent);
    if (!scenes[0] || !scenes[1] || !scenes[2]) return;
    if (surface) DestroyWindow(surface);
    screen = mode;
    started = GetTickCount();
    percent = slide = 0;
    RECT rect = { 0, 0, px(580), px(446) }, area;
    AdjustWindowRectExForDpi(&rect, GetWindowLongW(parent, GWL_STYLE), FALSE, GetWindowLongW(parent, GWL_EXSTYLE), dpi);
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &area, 0);
    int width = rect.right - rect.left, height = rect.bottom - rect.top;
    SetWindowPos(parent, NULL, (area.left+area.right-width)/2, (area.top+area.bottom-height)/2,
        width, height, SWP_NOZORDER | SWP_NOACTIVATE);
    HWND ok = GetDlgItem(parent, IDOK), cancel = GetDlgItem(parent, IDCANCEL);
    const wchar_t *title = mode == INSTALL ? copy->install : copy->removing;
    SetWindowTextW(parent, title);
    surface = CreateWindowExW(0, L"STATIC", title, WS_CHILD | WS_CLIPSIBLINGS,
        0, 0, px(580), px(446), parent, NULL, module, NULL);
    SetWindowSubclass(surface, panel, 1, 0);
    SetWindowPos(surface, HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
    SetTimer(surface, 2, 1, NULL);
    ShowWindow(ok, SW_HIDE);
    ShowWindow(cancel, SW_HIDE);
    SetTimer(surface, 1, 120, NULL);
}

__declspec(dllexport) void Install(HWND parent) { show(parent, INSTALL); }
__declspec(dllexport) void Remove(HWND parent) { show(parent, REMOVE); }

#include "wizard.h"
