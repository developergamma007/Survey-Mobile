export const SCREEN_PADDING = 16;

export const layoutStyles = {
    root: {
        flex: 1,
        width: '100%' as const,
        backgroundColor: '#e8eef5',
    },
    scrollContent: {
        paddingHorizontal: SCREEN_PADDING,
        paddingBottom: 24,
        flexGrow: 1,
    },
};
