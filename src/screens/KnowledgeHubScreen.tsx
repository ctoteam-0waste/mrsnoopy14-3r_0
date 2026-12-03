import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft, Clock } from 'lucide-react-native';
import { ARTICLES, articleThumb } from '../data/articles';
import { useTheme, makeStyles } from '../theme';
import { StatusBarFiller } from '../components/shared/StatusBarFiller';
import { festiveStatusColor, festivePlainHeader, festiveGhostBtn, festiveHeaderText, hasFestiveHeader } from '../theme/festival';
import { FestiveHeaderDecor } from '../components/festive/Festival';

export function KnowledgeHubScreen({ navigation }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [featured, ...rest] = ARTICLES;

  return (
    <SafeAreaView style={styles.container}>
      {hasFestiveHeader() && <StatusBar barStyle="light-content" />}
      {hasFestiveHeader() && <StatusBarFiller color={festiveStatusColor('#000000')} />}
      {/* Header */}
      <View style={[styles.header, festivePlainHeader()]}>
        <FestiveHeaderDecor />
        <TouchableOpacity style={[styles.backBtn, festiveGhostBtn()]} onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('App')}>
          <ChevronLeft size={24} color={festiveHeaderText(colors.text)} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, hasFestiveHeader() && { color: '#ffffff' }]}>Knowledge hub</Text>
        <View style={styles.placeholderBox} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Featured article — full-bleed image with gradient overlay */}
        <TouchableOpacity
          style={styles.featuredCard}
          activeOpacity={0.9}
          onPress={() => navigation.navigate('ArticleDetail', { id: featured.id })}
        >
          <Image source={{ uri: featured.image }} style={styles.featuredImg} resizeMode="cover" />
          <LinearGradient
            colors={['transparent', 'rgba(2,6,23,0.55)', 'rgba(2,6,23,0.92)']}
            style={styles.featuredOverlay}
          />
          <View style={styles.featuredContent}>
            <View style={[styles.categoryChip, { backgroundColor: featured.categoryColor }]}>
              <Text style={styles.categoryChipText}>{featured.category}</Text>
            </View>
            <Text style={styles.featuredTitle}>{featured.title}</Text>
            <View style={styles.metaRow}>
              <Clock size={12} color="rgba(255,255,255,0.75)" />
              <Text style={styles.featuredMeta}>{featured.readTime} • {featured.date}</Text>
            </View>
          </View>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Latest articles</Text>

        {/* Article list with image thumbnails */}
        <View style={styles.listContainer}>
          {rest.map((article) => (
            <TouchableOpacity
              key={article.id}
              style={styles.articleRow}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('ArticleDetail', { id: article.id })}
            >
              <Image source={{ uri: articleThumb(article.image) }} style={styles.articleThumbnail} resizeMode="cover" />
              <View style={styles.articleInfo}>
                <Text style={[styles.categoryLabel, { color: article.categoryColor }]}>{article.category}</Text>
                <Text style={styles.articleTitle} numberOfLines={2}>{article.title}</Text>
                <View style={styles.metaRow}>
                  <Clock size={11} color={colors.textFaint} />
                  <Text style={styles.articleMeta}>{article.readTime} • {article.date}</Text>
                </View>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  container: { flex: 1, backgroundColor: c.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 40, paddingBottom: 16, maxWidth: 800, width: '100%', alignSelf: 'center' },
  backBtn: { padding: 8, backgroundColor: c.surface, borderRadius: 12, elevation: 1 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: c.text },
  placeholderBox: { width: 40 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40, maxWidth: 800, width: '100%', alignSelf: 'center' },

  featuredCard: { borderRadius: 24, overflow: 'hidden', marginBottom: 28, elevation: 4, shadowColor: '#000', shadowOffset: { height: 6, width: 0 }, shadowOpacity: 0.15, shadowRadius: 14, backgroundColor: '#0f172a' },
  featuredImg: { width: '100%', height: 240 },
  featuredOverlay: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 170 },
  featuredContent: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18 },
  categoryChip: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100, marginBottom: 10 },
  categoryChipText: { color: 'white', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  featuredTitle: { fontSize: 20, fontWeight: '800', color: 'white', lineHeight: 27, marginBottom: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  featuredMeta: { fontSize: 12, color: 'rgba(255,255,255,0.75)', fontWeight: '600' },

  sectionTitle: { fontSize: 18, fontWeight: '800', color: c.text, marginBottom: 14 },
  listContainer: { gap: 14 },
  articleRow: { flexDirection: 'row', backgroundColor: c.surface, padding: 10, borderRadius: 18, alignItems: 'center', elevation: 1, borderWidth: 1, borderColor: c.border },
  articleThumbnail: { width: 86, height: 86, borderRadius: 14, marginRight: 14, backgroundColor: c.surfaceAlt },
  articleInfo: { flex: 1, paddingRight: 4 },
  categoryLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginBottom: 4 },
  articleTitle: { fontSize: 15, fontWeight: '700', color: c.text, marginBottom: 6, lineHeight: 20 },
  articleMeta: { fontSize: 11.5, color: c.textFaint, fontWeight: '500' },
}));
